import { readConfig } from "./config.js";
import { messageOf } from "./errors.js";
import { log } from "./log.js";
import { startRelay } from "./server.js";
import { StellarChain } from "./stellar.js";

const config = readConfig(process.env);
const issuer = config.asset.getIssuer();
if (!issuer) throw new Error("The dollar needs an issuer");
const relay = await startRelay({
  port: config.port,
  databasePath: config.databasePath,
  allowedOrigins: config.allowedOrigins,
  addressHeader: config.addressHeader,
  grantsPerDay: config.grantsPerDay,
  chain: new StellarChain(config),
  network: {
    passphrase: config.passphrase,
    rpcUrl: config.rpcUrl,
    token: config.asset.contractId(config.passphrase),
    assetCode: config.asset.getCode(),
    assetIssuer: issuer,
    channelWasm: config.channelWasm,
    testCelebrant: config.testCelebrant,
  },
});
log("relay started", { port: config.port, writeMs: relay.store.timeWrite() });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    log("relay stopping", { signal });
    relay.stop().then(
      () => process.exit(0),
      (error: unknown) => {
        log("relay didn't stop cleanly", { error: messageOf(error) });
        process.exit(1);
      },
    );
  });
}
