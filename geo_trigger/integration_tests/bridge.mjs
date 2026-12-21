import { readFile } from "node:fs/promises";
import { createApp, startWidgetBridge } from "../server.mjs";
import { createRuntime } from "../runtime.mjs";
import { createInterface } from "node:readline";
const home = process.argv[2];
let sink;
const runtime = createRuntime({
  ha: {
    connect(x) {
      sink = x;
    },
  },
  file: home + "/test.json",
  request: async () => ({ ok: true }),
});
const config = {
  language: "auto",
  widgetsAdminOnly: false,
  devices: [
    {
      type: "car",
      name: "Tesla",
      position: "device_tracker.test",
      gear: "sensor.gear",
      presence: "binary_sensor.driver",
      places: [
        {
          name: "Dom",
          center: [52, 21],
          inside: 60,
          near: 250,
          horizon: 1000,
          drive: true,
          navigate: false,
          tolerance: 90,
        },
      ],
    },
  ],
};
await runtime.configure(config);
sink.snapshot(
  [
    {
      entity_id: "device_tracker.test",
      last_updated: new Date(Date.now() - 30000).toISOString(),
      state: "home",
      attributes: { latitude: 52, longitude: 21 },
    },
    { entity_id: "sensor.gear", state: "p" },
    { entity_id: "binary_sensor.driver", state: "on" },
  ],
  null,
  {},
);
const bridge = await startWidgetBridge(runtime, home);
const app = createApp(runtime, { home, ingress: "127.0.0.1" });
await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
const result = await fetch(
  "http://127.0.0.1:" + app.address().port + "/api/widgets",
  { method: "POST" },
);
const installed = await result.json();
if (!installed.cardsCurrent || !installed.integrationCurrent)
  throw Error("Installation failed");
for (const [file, size] of [["icon.png", 256], ["icon@2x.png", 512]]) {
  const png = await readFile(home + "/custom_components/geo_trigger/brand/" + file);
  if (png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size)
    throw Error("Unexpected brand image size");
}
app.close();
console.log("ready");
for await (const line of createInterface({ input: process.stdin })) {
  if (line === "clear") await runtime.configure({ ...config, devices: [] });
  else if (line === "move")
    sink.event({ data: {
      entity_id: "device_tracker.test",
      new_state: {
        state: "not_home",
        last_updated: new Date().toISOString(),
        attributes: { latitude: 52.002, longitude: 21 },
      },
    } });
  else if (line === "add")
    await runtime.configure({
      ...config,
      devices: [
        ...config.devices,
        {
          type: "tracker",
          position: "device_tracker.test",
          name: "GPS",
          places: [{ ...config.devices[0].places[0], drive: false }],
        },
      ],
    });
  else
    sink.event({
      data: { entity_id: "sensor.gear", new_state: { state: line } },
    });
}
bridge.closeAllConnections();
bridge.close();
await runtime.stop();
