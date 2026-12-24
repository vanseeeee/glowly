// The ws client passes its own createConnection, bypassing Node's global
// proxy agent. Supply the same local proxy explicitly for the tunnel socket.
const { createRequire } = require("node:module");
const { resolve } = require("node:path");
const fromTunnel = createRequire(
  resolve("data/tunnel/node_modules/tunnelmole/package.json"),
);
async function main() {
  if (process.env.TELEGRAM_PROXY) {
    const { default: TunnelSocket } =
      await import("../data/tunnel/node_modules/tunnelmole/dist/src/websocket/host-ip-websocket.js");
    const WS = Object.getPrototypeOf(TunnelSocket);
    const ProxyAgent = fromTunnel("https-proxy-agent");
    const agent = new ProxyAgent(process.env.TELEGRAM_PROXY);
    Object.setPrototypeOf(
      TunnelSocket,
      class extends WS {
        constructor(url) {
          super(url, { agent });
          this.once("open", () =>
            console.log("Transport:", this._socket.remotePort),
          );
          this.once("close", (code) => console.log("Closed:", code));
        }
      },
    );
  }
  await import("../data/tunnel/node_modules/tunnelmole/dist/bin/tunnelmole.js");
}
void main();
