IoTiX Project Overview
======================

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.23424337.svg)](https://doi.org/10.5281/zenodo.23424337)

**IoTiX** is a block- and form-based visual programming language and editor currently being developed by [Petr John](mailto:john.p@fit.vut.cz), [Jiří Hynek](mailto:hynek@fit.vut.cz), [Tomáš Hruška](mailto:hruska@fit.vut.cz) and [Pavel Smrž](https://www.fit.vut.cz/person/smrz/.en)
at [BUT FIT](https://www.fit.vut.cz/.en), primarily aimed at automating smart devices on mobile phones.

The first prototype was created through a collaboration between BUT FIT and [Logimic](https://www.logimic.com/cs/) as part of the project _Services for Water Management and Monitoring Systems in Retention Basins_.

More information is available on the [Pocketix GitHub Organization](https://github.com/pocketix).

This repository is the **umbrella project** for the IoTiX ecosystem: it ties together the editors and the interpreter as git submodules so the whole stack can be cloned and run together.

Submodules
----------

| Submodule                                                   | Description                                                                |
|-------------------------------------------------------------|----------------------------------------------------------------------------|
| [`iotix-react`](https://github.com/pocketix/iotix-react)    | React-based VPL editor for designing automation flows                      |
| [`iotixng`](https://github.com/pocketix/iotixng)            | Angular-based VPL editor for designing automation flows                    |
| [`iotix-node`](https://github.com/pocketix/iotix-node)      | Node.js interpreter that executes automation flows produced by the editors |

### Cloning

```bash
git clone --recurse-submodules https://github.com/pocketix/iotix.git
cd iotix
```

To reproduce a release, clone its tag. The tag fixes the commit of every component (the submodules), and the repository's CI run of the tag is that release's test result:

```bash
git clone --branch <tag> --recurse-submodules https://github.com/pocketix/iotix.git
```

If you already cloned without `--recurse-submodules`:

```bash
git submodule update --init --recursive
```

### Full source archive

GitHub's source zip of a release leaves the submodule folders empty. `scripts/build-full-zip.sh [tag]` builds `iotix-<tag>-full.zip` with every submodule included, from a fresh clone of the tag:

```bash
scripts/build-full-zip.sh v3.1.0
```

The v3.1.0 archive is on Zenodo as [10.5281/zenodo.25283484](https://doi.org/10.5281/zenodo.25283484), the v3.0.0 archive as [10.5281/zenodo.23424338](https://doi.org/10.5281/zenodo.23424338).

### Requirements

*   Node.js 22.12 or newer (`^22.12.0 || >=24.0.0`) with npm. The editors' toolchains (Angular 20, Vite 8, Cypress 16) need it; the interpreter alone runs on Node.js 20.19 or newer. Every repository declares its range in `package.json` (`engines`).
*   Google Chrome, for the editors' Cypress tests.
*   Every repository commits its `package-lock.json`; install with `npm ci` to get exactly the locked versions.

### Reproducing the tests

`scripts/reproduce.sh` installs, builds and tests every component at the commits this repository pins, and prints the versions it ran with and a pass/fail summary. It is what this repository's CI runs on every push and tag.

```bash
scripts/reproduce.sh                              # everything
scripts/reproduce.sh iotix-node example-backend   # only the interpreter and the example host (no Chrome needed)
```

| Component         | What runs                                                                                     |
|-------------------|-----------------------------------------------------------------------------------------------|
| `iotix-node`      | Mocha unit tests and the shared evaluation fixtures, with c8 coverage (`npm run coverage`)   |
| `example-backend` | Endpoint, evaluation, validation and authorization tests, including the paper's retention example (Figure 4) |
| `iotix-react`     | Cypress component tests, a type-check of the specs, the library's coverage under the component tests (istanbul), Cypress E2E tests against the demo |
| `iotixng`         | The same as `iotix-react`                                                                     |

The evaluation fixtures in [iotix-shared-tests](https://github.com/pocketix/iotix-shared-tests) (`fixtures/evaluation/`, a submodule of the interpreter and both editors) tie the components together: each is a program with input values and the commands, parameter writes or error the interpreter must produce, invalid programs included. The interpreter's suite runs every case, and both editors must load and save every program unchanged.

Run the retention example
-------------------------

This takes you from a fresh clone to the paper's retention program (Figure 4) evaluated in an editor demo. Everything runs locally. Every evaluation is a dry run against `example-backend/snapshot.json`, so no command reaches a real device.

1. **Prerequisites:** git, and Node.js 22.12 or newer with npm. The editors need 22.12 (`^22.12.0 || >=24.0.0`); the interpreter alone runs on Node.js 20.19 or newer (see [Requirements](#requirements)).
2. **Clone** with the submodules:
   ```bash
   git clone --recurse-submodules https://github.com/pocketix/iotix.git
   cd iotix
   ```
3. **Start the example backend** and leave it running:
   ```bash
   cd example-backend
   npm run setup   # installs Mocha, and installs and builds ../iotix-node
   npm start       # prints "IoTiX example backend on http://localhost:3000"
   ```
4. **Start the Angular editor demo** against the backend. In a second terminal, from the repository root:
   ```bash
   cd iotixng
   npm ci
   API_BASE_URL=http://localhost:3000 npm run start:demo
   ```
   When it prints `Compiled successfully`, open <http://localhost:4200>.
5. **Load the retention program.** Open the side panel with the **«** button next to the *IoTiXng* title. Under **Settings**, pick **Retention Basin** in *Select a Group*. Scroll down to *Available programs*, where **Retention** is already selected, and click **Use Selected Program**, then close the panel with **»**. The editor now shows the retention program: a Fork whose If checks the tank's fill level, with an Else.
6. **Evaluate:** press the lightning-bolt button in the editor's toolbar. A message at the bottom of the page shows `Triggered capability LT22222.setRelay1 with parameters ["close"]`. The backend returned the command `22.1` (device `22`, the relay controller; capability `1`, `setRelay1`) with the parameter `close`, because the snapshot's tank is 72 % full and relay 1 is open. Nothing is sent to a device and nothing is stored.
7. **Run the test** that checks this result. From the repository root:
   ```bash
   cd example-backend
   npm test   # includes "evaluates the retention program of the paper (Figure 4) into its expected command"
   ```

**Integrating your own host.** [`example-backend/server.js`](example-backend/server.js) is a complete host in one file. There, `createHost()` implements the interpreter's `IReferenceManager` (`load`, `store`) and `ICommander` (`sendCommands`) over the snapshot, and `runProgram()` connects them to a `ProgramRunner`. Replace them with your own device data and command dispatch. Passing the language with `setLanguage()` is optional: with it, programs are validated against the devices' language before they run; without it, validation is skipped.

IoTiX Editor (React & Angular)
-------------------------------

**iotix-react** and **iotixng** provide drag-and-drop interfaces for designing automation flows. These editors are ideal for non-programmers and built on React and Angular respectively.

*   [React Editor Demo](https://pocketix.github.io/iotix-react/)
*   [Angular Editor Demo](https://pocketix.github.io/iotixng/)

### Key Features

*   Block and form-based editing
*   Configurable conditions and actions
*   Device integration and workflow logic
*   Compatible with IoTiX scripting

### Quick Start

```bash
cd iotix-react   # or iotixng
npm run install:all
npm run start:demo
```

IoTiX Node Interpreter
-----------------------

**iotix-node** is the backend logic engine that interprets automation flows from the editors and outputs clean, testable commands — with zero risk of triggering hardware unintentionally.

### Key Features

*   Dry-run automation execution
*   Command & state generation engine
*   Extendable with custom device logic

### Run a Program

```ts
const runner = new ProgramRunner()
	.setCommander(commander)
	.setReferenceManager(referenceManager)
	.parseProgram(program);

const { commands, toUpdate } = await runner.run();
```

### Testing

```bash
cd iotix-node
npm ci
npm test            # or npm run coverage
```

Example Backend
---------------

[`example-backend`](example-backend) serves the device groups and programs for the editor demos and evaluates programs with **iotix-node** for their Evaluate button. The public demos run without it, on a bundled snapshot of the same data. Its README documents the API and how to point a demo at it:

```bash
cd example-backend
npm run setup && npm start
```

Related Links
-------------
*   [Pocketix GitHub Org](https://github.com/pocketix)
*   [Node Core for IoT](https://github.com/pocketix/pocketix-node-core)

Contributing & License
----------------------

All IoTiX components are open-source under the MIT License. Contributions are warmly welcomed via pull requests on GitHub.
