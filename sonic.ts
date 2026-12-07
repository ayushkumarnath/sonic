import { main } from "./src/cli.js";

void main().then((code) => { process.exitCode = code; });
