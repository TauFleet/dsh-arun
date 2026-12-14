# dsh-arun

Agents run as dsh sessions in boxes of fleet's gateway
(https://github.com/TauFleet/fleet/blob/dev/docs/fleet-gateway/index.md), served
as arun backends: dsh-arun's dsh bundle keeps the runs, each a dsh session and a
box of its own, and their lifecycle (docs/dsh-arun/runs.md); serves the agents of
each harness built on it as the harness's fleet service, each call as its
caller's (docs/dsh-arun/backend.md); has the world a run's session's tools work
in, its box, which a harness's agent preset includes, and the preset's plugins
that make a dsh session a run's (docs/dsh-arun/world.md, docs/dsh-arun/preset.md);
has the route `fleet` of dsh's LLM layer, the gateway's models, which any
session may be on (docs/dsh-arun/models.md); and the box terminal, a shell in
a run's box from the web UI (docs/dsh-arun/shell.md), and the web client's tab
for it (docs/dsh-arun/client.md). Nothing of dsh-arun's runs in a box: a harness lays
out a run's box, and dsh-arun gets back what the run gave, from the host,
through the box API. This page is how its parts are put together, and what a
harness gives it; each part's page is what it does.

dsh-arun is one of the gateway's clients, and the fleet server of each
harness's service, an arun backend, which the gateway's own `arun` carries calls
to: it knows boxes by the gateway's ids and labels, and the gateway knows
nothing of dsh. It knows nothing of what a harness's agents are: a TAU, its
format and its runner's helpers are dsh-tau's
(https://github.com/TauFleet/dsh-tau), a harness on dsh-arun.

## Harnesses

A harness (`@sleepymug/dsh-arun/harness`'s `Harness`) is a dsh plugin of its
own bundle's, listed after dsh-arun's, which hands dsh-arun what it runs with
`ctx.arunBackend.serve(harness)`; dsh-arun registers its service with the
gateway, and settles once it is registered, or is refused, as `NAME_TAKEN`
while another serves the name. A harness gives:

| Field | What it is |
|---|---|
| `service` | Its fleet service: fleet's `ServiceDefinition` (https://github.com/TauFleet/fleet/blob/dev/docs/fleet/index.md), but its `routes`, which it makes of the backend dsh-arun gives for each call, `routes(backendOf)`: at least arun's `Agents` and `Runs`, so that it is an arun backend, which the gateway's `arun` knows by the service's name, and its runs' ids as `<name>/<id>`; arun's own `routes` serve those, and a harness may serve more of its own. |
| `boxServices` | The services, by name, a run's box is made with beside every plain service registered, those that are no arun backend, and the gateway's `arun`, as its own service, whose package puts its command in the box. |
| `preset` | The dsh agent preset of its runs' sessions, which its bundle declares (docs/dsh-arun/preset.md). |
| `resetNotice` | What a run's model is told once its box was set up again. |
| `startModel()` | The model a run's session starts on; dsh's default without it. |
| `agents(caller)`, `describe(name, caller)` | Its agents, as arun describes an agent, `describe` refusing a name it has not as `not_found`. |
| `admit(call, start, folder)` | A call of its agent by name, as arun's `Runs.Submit` brings it, admitted into the run's plan, before any box is made: the agent's working directory in the box, each file of the call with its place there and what the agent's description says it is, the session's first message, whether `init` runs first, and what the box is made with, its image, its environment and labels of the harness's own; and the harness's own part, JSON, which dsh-arun keeps with the run and gives back. It keeps what it needs of the run in the run's folder. Its `ConnectError` fails the submit as it is; any other, as `invalid_argument`. |
| `furnish(run, box)` | Lay the started box out for the run from its plan, the same each time: as the run begins, and each time its box is set up again, after it was gone. |
| `init(run, box)` | For a run whose plan says so, before the prompt, in its box, which it occupies: what comes next, the run done without its agent, its text given, or the session given a prompt. A run released meanwhile, or a dsh that stops, aborts its signal. |

dsh-arun gives back, for each caller, as each call's context says it
(docs/dsh-arun/backend.md), a `HarnessBackend`: arun's `Backend`, its agents the
harness's, its runs those of the harness's the caller reaches, and `start(start,
admit)`, a run whose admission the harness makes itself, as an RPC of its own
brings a call, which goes through the same run's life as `submit`'s. dsh-tau's
`tau.v1.Taus.Submit`, a TAU by value, is one.

A harness's preset's plugins reach a run's harness through
`ctx.arunRuns.harnessOf(session)`, and its own part of the run's plan through
`ctx.arunRuns.entry(session)`'s `harness`.

## Design

- **Parts are given what they use.** A class takes what it builds on in
  its constructor, as one object of named dependencies, such as
  `new Runs({ registry, fleet, platform, boxesProject })`, and reaches nothing
  else: no other service of dsh's context, and nothing of the process but
  through its `Platform`. A test gives each its own.
- **Each is given an interface.** A part is typed by what it uses of
  another, not by its class: the runs are, on dsh's context, the backend's
  `RunLifecycle` and the box world's and presets' `RunBoxes`
  (`runs/ports.ts`); the backend reaches dsh's sessions through its
  `Sessions`; and the runs reach fleet's gateway through their `FleetPort`,
  its boxes as the fleet SDK's `FleetBox` is (`runs/fleet.ts` gives one of the
  client's). A test gives a fake of it, `FakeFleet` of
  `@sleepymug/dsh-arun/testing`, whose boxes are folders, each serving the box
  API in the test's own process, or a gateway in the test's own process, its
  boxes Docker's.
- **The platform** (`platform.ts`) is what the runs, the backend and a
  harness take of the process: `log`, where they say what they do, `now`,
  `newId` and `after`, a timer that keeps nothing alive. `systemPlatform(name)`
  is the process's own, which logs on dsh's stderr after `<name>:`, `dsh-arun:`
  by default, since dsh's logger shows no info.
- **dsh is reached at the edges.** The runs and the backend (`runs/`,
  `backend/`) import nothing of dsh's, but cordis's `Context`, in the plugins
  that put them together. What speaks dsh is in its own folders: `dsh/`, the
  adapters that give the backend dsh's sessions, archive and agents' turns;
  `world/`, the file system and subprocess runtime a run's session's tools work
  through, in its box, and the spill store; `preset/`, the plugins a harness's
  agent preset mounts; `models/`, the route `fleet`, dsh's LLM adapter over
  the gateway's models, with pi-ai's pi-messages client; `shell/`, the box
  terminal's shells and their routes on dsh's web connection; and `client/`, the web client's tab, which runs in the
  browser and reaches dsh, and nothing of dsh-arun's host half, through the web
  client's services.
- **The gateway is reached through its client.** `arun-runs` connects one
  client, `ctx.fleet`, on the gateway's clients' socket, which every watch of a
  box, and each harness's service's tunnel, are held on; the client makes its
  connection again when the gateway loses it, and takes them back
  (https://github.com/TauFleet/fleet/blob/dev/docs/fleet/index.md).
- **The plugins put the parts together.** Each dsh plugin checks its config,
  builds its parts on the services it injects, and provides them;
  `services.ts` declares every service dsh-arun provides on dsh's context,
  `ctx.fleet`, `ctx.arunRuns` and `ctx.arunBackend`, which a plugin that uses
  one declares with `import type {} from '@sleepymug/dsh-arun/services'`. A name
  says whose a thing is: `fleet` names only what is fleet's, its gateway's
  client, `ctx.fleet`, and the route `fleet` of the gateway's models;
  dsh-arun's rows are `arun-runs`, `arun-spill`, `arun-backend`,
  `arun-models`, `arun-shell` and `dsh-arun`, the package's own, and the
  modules a preset mounts are named for the box.
- **Two plugins, in the order they need each other.** The spill store, the
  route `fleet` and a preset's box world need the runs, and the backend needs
  them and dsh's session controller too. So the runs are a plugin of their
  own, which needs only the gateway, and the backend comes after:

  ```
  gateway  ←  arun-runs  ←  arun-spill, arun-models, a preset's box-fs and box-subprocess
                  ↑
             arun-backend  →  session controller
                  ↑
             each harness's plugin
  ```

- **One dsh home.** A plugin's config names the dsh home, and `paths.ts`
  gives every place in it: dsh-arun's own folder, `arun/`; the registry of the
  runs, with each run's folder, `arun/runs/`; and the folder of the runs of
  boxes that are no run's, `arun/boxes/`.
- **Shared helpers** are in `util/`: `Queue` and `KeyedQueue`, which run
  operations one after another, for each key, such as a session; `abortable`,
  which stops waiting for a promise when a signal aborts; `messageOf`, what a
  thrown value says; and `streamOf` and `Pushed`, a call's requests as a
  stream, known at once or pushed while the call lasts.
- **Testing a harness** is `@sleepymug/dsh-arun/testing`'s: `testBackend`, the
  runs and their service on a fake gateway and fake sessions, which serves a
  harness as `ctx.arunBackend` would, without the gateway, or gives its
  service's definition for a test's own gateway to serve; `FakeFleet`,
  `FakeSessions`, `manualPlatform`, a platform whose time the test moves, and
  `fleetOf`, the runs' port over a fleet SDK client.

## Provides

Beside each part's own modules:

- `@sleepymug/dsh-arun/harness`, the harness's interface, and what dsh-arun
  gives back;
- `@sleepymug/dsh-arun/services`, the services' declarations;
- `@sleepymug/dsh-arun/paths`, `arunPaths(dshHome, plugin)`, the places in a
  dsh home, which fails, naming the plugin, for a home that is not an
  absolute path;
- `@sleepymug/dsh-arun/platform`, the platform;
- `@sleepymug/dsh-arun/testing`, what a harness's tests stand in for dsh and
  the gateway with.

## Built on

- fleet's gateway, `fleet-gateway`, which must be running
  (https://github.com/TauFleet/fleet/blob/dev/docs/fleet-gateway/index.md),
  reached as a user, with the token of fleet's client config, which
  `fleet-gateway init` writes, or `$FLEET_TOKEN`, through `@sleepymug/fleet`,
  whose `ARUN_SERVICE` and `isArunBackend` say the gateway's own service and
  which services are arun backends; the box API's and the gateway API's types,
  `@sleepymug/fleet-protocol`; and its pack's trees,
  `@sleepymug/fleet-protocol/pack`.
- `@sleepymug/arun`, for arun's protocol, its routes, `Backend`, `Agents` and
  `Runs`, and its archives, `@sleepymug/arun/wire-tar`.
- `@connectrpc/connect` and `@bufbuild/protobuf`, for the box API's calls
  and the services'.
- pi-ai, `@earendil-works/pi-ai`, for the route `fleet`'s calls of the
  gateway's models, at the version the gateway runs.

## How it runs

dsh's `web` profile lists dsh-arun after dsh's base and web bundles, and the
harnesses built on it after it, in `$DSH_HOME/profiles/web/package.json`, as
dsh-tau's install has it
(https://github.com/TauFleet/dsh-tau/blob/dev/docs/install.md):

```json
{
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@sleepymug/dsh-arun", "@sleepymug/dsh-tau"] } }
}
```

dsh has no dependencies between bundles: a harness's bundle needs dsh-arun's
listed too, or its plugin waits for `ctx.arunBackend`, which nothing provides,
and says nothing.
