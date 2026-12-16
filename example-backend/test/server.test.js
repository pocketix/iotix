const assert = require("node:assert");
const {server, config, runProgram, createHost} = require("../server");
const snapshot = require("../snapshot.json");

let base;

before(() => new Promise(resolve => server.listen(0, () => {
    base = `http://localhost:${server.address().port}`;
    resolve();
})));

after(() => server.close());

const get = (url) => fetch(base + url);
const run = (program) => fetch(`${base}/programs/v1/run`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(program)
});

it("serves groups, programs and meta-languages from the snapshot", async () => {
    assert.deepStrictEqual(await (await get("/groups")).json(), snapshot.groups);
    assert.deepStrictEqual(await (await get("/groups/1")).json(), snapshot.groupsById["1"]);
    assert.deepStrictEqual(await (await get("/programs/ofGroup/1")).json(), snapshot.programsOfGroup["1"]);
    assert.deepStrictEqual(await (await get("/programs/ofGroup/2")).json(), []);
    assert.deepStrictEqual(await (await get("/programs/meta/v1")).json(), snapshot.metaLanguages.v1);
    assert.strictEqual((await get("/groups/99")).status, 404);
    assert.strictEqual((await get("/programs/meta/v9")).status, 404);
});

it("evaluates the snapshot programs into commands named by device uid", async () => {
    const [first, second] = snapshot.programsOfGroup["1"];

    assert.deepStrictEqual(await (await run(first.data)).json(), [{name: "1.3", params: ["false"]}]);

    // The second program switches the strip off in the morning and evening hours
    // while the tank is above 50 %; otherwise only when socket 1 is off, which it is not.
    const hour = new Date().getHours();
    const daytime = (hour > 5 && hour < 12) || (hour > 13 && hour < 23);

    assert.deepStrictEqual(await (await run(second.data)).json(), daytime ? [{name: "1.3", params: ["false"]}] : []);
});

it("evaluates the retention program of the paper (Figure 4) into its expected command", async () => {
    const [retention] = snapshot.programsOfGroup["4"];
    const response = await run(retention.data);

    // The tank is 72 % full and relay 1 is open, so the program closes the
    // relay to start the pump. iotix-shared-tests runs the same program for
    // every combination of level and relay state (fixtures/evaluation/retention.json).
    assert.strictEqual(response.status, 200);
    assert.deepStrictEqual(await response.json(), [{name: "22.1", params: ["close"]}]);
});

it("evaluates the irrigation program, which uses meta-language v2, into its expected command", async () => {
    const [, irrigation] = snapshot.programsOfGroup["4"];

    assert.deepStrictEqual(await (await get("/programs/meta/v2")).json(), snapshot.metaLanguages.v2);

    // The tank is 72 % full (neither overflowing nor nearly empty) and the garden
    // has not been watered (cycles = 0), so the While gives one valve pulse and its
    // Write ends the loop. iotix-shared-tests runs the same program for every
    // branch (fixtures/evaluation/irrigation.json).
    const response = await run(irrigation.data);

    assert.strictEqual(response.status, 200);
    assert.deepStrictEqual(await response.json(), [{name: "23.1", params: ["pulse"]}]);
});

it("maps non-numeric device uids in conditions and commands", async () => {
    const response = await run({
        block: [{name: "if", condition: "device_uid_1.Power === 50", block: [{name: "device_uid_1.2", params: ["x"]}]}]
    });

    assert.deepStrictEqual(await response.json(), [{name: "device_uid_1.2", params: ["x"]}]);
});

it("rejects names that are not device ids", async () => {
    const response = await run({block: [{name: "if", condition: "PowerStrip.Socket 1 === 1", block: []}]});

    assert.strictEqual(response.status, 400);
    assert.match((await response.json()).message, /Unknown device parameter or capability "PowerStrip.Socket"/);
});

it("rejects malformed programs", async () => {
    assert.strictEqual((await run({nothing: true})).status, 400);
    assert.strictEqual((await fetch(`${base}/programs/v1/run`, {method: "POST", body: "{"})).status, 400);
});

it("refuses a command the allowlist does not allow, in the sendCommands phase, and stores nothing", async () => {
    const [retention] = snapshot.programsOfGroup["4"];
    const host = (allowlist) => {
        const result = createHost({allowlist});
        const store = result.store;

        result.stored = 0;
        result.store = async (...args) => {
            result.stored++;
            return store(...args);
        };

        return result;
    };

    // Control: with relay 1 of device 22 allowed, the run completes and store() is called.
    const allowed = host({"22": [1]});

    assert.deepStrictEqual(await runProgram(retention.data, allowed), [{name: "22.1", params: ["close"]}]);
    assert.strictEqual(allowed.stored, 1);

    const refused = host({"22": [], "23": [1]});

    await assert.rejects(runProgram(retention.data, refused), {
        status: 403,
        message: 'ProgramRunner failed during "sendCommands": Not authorized to send 22.1'
    });
    assert.strictEqual(refused.stored, 0);
});

it("answers 403 for a command the configured allowlist does not allow", async () => {
    const [retention] = snapshot.programsOfGroup["4"];
    const allowlist = config.commandAllowlist;

    config.commandAllowlist = {...allowlist, "22": []};

    try {
        const response = await run(retention.data);

        assert.strictEqual(response.status, 403);
        assert.match((await response.json()).message, /during "sendCommands": Not authorized to send 22\.1/);
    } finally {
        config.commandAllowlist = allowlist;
    }
});

it("validates programs against the language built from the devices before running them", async () => {
    const response = await run({
        block: [{
            name: "fork", condition: "", block: [
                {name: "if", condition: "21.lvl_measurement_percentage_full > 50", block: [{name: "22.1", params: ["close", "now"]}]},
                {name: "while", condition: "23.cycles < 3", block: [{name: "23.1", params: ["pulse"]}]}
            ]
        }]
    });

    assert.strictEqual(response.status, 400);

    const {message} = await response.json();

    assert.match(message, /^ProgramRunner failed during "validate": /);
    assert.match(message, /block\[0\]\.block\[0\]\.block\[0\] "\d+\.1\.setRelay1": \[arity\] takes 1 parameter\(s\) \(p1\), got 2/);
    assert.match(message, /block\[0\]\.block\[1\] "while": \[parent\] must not be inside "fork"/);
});

it("allows cross-origin requests", async () => {
    const response = await fetch(`${base}/programs/v1/run`, {method: "OPTIONS"});

    assert.strictEqual(response.status, 204);
    assert.strictEqual(response.headers.get("access-control-allow-origin"), "*");
});
