import { rmSync } from "node:fs";
import { URL } from "node:url";

// Never allow removed test files to survive as stale compiled tests.
rmSync(new URL("../.cache/unit", import.meta.url), { recursive: true, force: true });
