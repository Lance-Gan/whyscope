import { formatDemoSummary } from "@whyscope/diagnostic-core";
import { demoFixture } from "../../../tests/fixtures/demo.ts";
import "./style.css";

const summary = document.querySelector<HTMLParagraphElement>("#fixture-summary");
const data = document.querySelector<HTMLPreElement>("#fixture-data");
if (!summary || !data) throw new Error("The foundation page is missing its fixture elements.");

summary.textContent = formatDemoSummary(demoFixture);
data.textContent = JSON.stringify(demoFixture, null, 2);
