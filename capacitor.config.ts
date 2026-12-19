import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android wrapper. `npm run android:sync` builds the static export into `out/` and copies it
 * into the native project; `npm run android:bundle` produces the release .aab.
 */
const config: CapacitorConfig = {
  appId: "app.tactictap.hub",
  appName: "TacticTap",
  webDir: "out",
  backgroundColor: "#0A0A0A",
  android: {
    backgroundColor: "#0A0A0A",
    allowMixedContent: false,
  },
};

export default config;
