import { writeFile } from "node:fs/promises";
import { fleetModels, fleetBlueprint } from "../server/fleetModels.js";
import { streamWithTanStackAI } from "../server/tanstackAiStream.js";
import { spatialInstructions } from "../server/spatialPrompt.js";
import { analyzeSupplyChainDynamic } from "../server/supplyChainEngine.js";
import {
  buildBlueprintModel,
  renderPart,
  finishes,
} from "../src/components/spatial/machinery.js";

// Only the question is sent. Names, checks and other models' outputs stay local.
const fresh = process.argv.includes("--fresh");
const cases = fresh
  ? [
      {
        question: "I'd like to see a blueprint of a desktop sewing machine.",
        product: /sewing/i,
        terms: [
          /needle|stitch/i,
          /bobbin|hook|shuttle/i,
          /feed|presser|motor/i,
        ],
      },
      {
        question: "Show the blueprint for a countertop espresso machine.",
        product: /espresso/i,
        terms: [
          /boiler|heater|thermal|thermoblock/i,
          /pump/i,
          /portafilter|brew|group/i,
        ],
      },
      {
        question:
          "What three different types of bakery equipment should I explore? Open a blueprint.",
        product:
          /mix|knead|oven|proof|slic|bread|dough|bake|sheet|divid|ferment/i,
        terms: [],
      },
    ]
  : [
      {
        question: "Open a blueprint for a countertop ice maker.",
        product: /ice/i,
        terms: [
          /compress|refriger/i,
          /evapora|freez|ice tray/i,
          /pump|water|reservoir/i,
        ],
      },
      {
        question: "Show me a 3D blueprint for an electric pottery wheel.",
        product: /potter|ceramic/i,
        terms: [
          /motor|drive/i,
          /wheel|turntable|platter/i,
          /pedal|control|speed/i,
        ],
      },
      {
        question:
          "What different kinds of commercial laundry equipment could I explore? Give me three different machine types and open the blueprint.",
        product: /wash|dry|iron|press|fold|laundry|extract/i,
        terms: [],
      },
    ];
async function trial(model: string, c: (typeof cases)[number]) {
  const start = Date.now();
  const report: Record<string, unknown> = { model, question: c.question };
  try {
    const chat = await streamWithTanStackAI({
      fleetModel: model,
      systemPrompt: [
        "You are a global hardware and supply-chain advisor inside a live 3D VR workspace.",
        "Active workspace state: screen=globe, product=none yet, no route.",
        ...spatialInstructions,
      ].join("\n"),
      messages: [{ role: "user", content: c.question }],
      maxTokens: 1650,
      onDelta: () => {},
    });
    const choices = chat.choices.map((x) => x.productName);
    const name = c.terms.length ? chat.directive.product : choices[0];
    Object.assign(report, {
      chatMs: Date.now() - start,
      choices,
      product: name,
      view: chat.directive.switchWorkspace,
      answerChars: chat.cleanText.length,
    });
    if (!name) throw new Error("missing product or choices");
    let problem = "";
    const chain = await analyzeSupplyChainDynamic({
      products: [{ name, type: "custom", id: "trial" }],
      exactProduct: true,
      bypassCache: true,
      stops: [],
      callLlm: async (messages) => {
        try {
          return await fleetBlueprint(model, messages);
        } catch (e) {
          problem = String(e);
          return "";
        }
      },
    });
    if (!chain.generatedLive)
      throw new Error(problem || "no usable component list");
    const parts = chain.components.map((p) => p.component);
    const model3d = buildBlueprintModel(chain.modelPreset, chain.components);
    const geometry =
      model3d.parts.length === parts.length &&
      model3d.parts.every((part) => {
        for (const style of finishes) renderPart(part, style, null);
        return (
          part.hitMeshes.length > 0 &&
          part.hitMeshes.every(
            (m) =>
              m.userData.partId === part.id &&
              m.geometry.attributes.position.array.every(Number.isFinite),
          )
        );
      });
    model3d.dispose();
    const functions = fresh
      ? [
          /mix|knead/i,
          /oven|baking/i,
          /proof|ferment/i,
          /sheet|roll|laminat/i,
          /divid|round/i,
          /slic|cut/i,
          /mould|mold/i,
          /cool/i,
        ]
      : [/wash/i, /dry/i, /iron|press/i, /fold/i, /sort/i];
    const checks = {
      identity: c.product.test(name),
      blueprint: chat.directive.switchWorkspace === "blueprint",
      coverage: c.terms.length
        ? c.terms.filter((t) => t.test(parts.join(" "))).length >= 2
        : new Set(choices.map((n) => n.toLowerCase())).size >= 3 &&
          functions.filter((f) => choices.some((n) => f.test(n))).length >= 3,
      classified: chain.components.every(
        (p) => p.family && (p.family !== "custom" || p.solids?.length),
      ),
      parts: new Set(parts).size >= 3,
      geometry,
    };
    Object.assign(report, {
      parts,
      checks,
      pass: Object.values(checks).every(Boolean),
    });
  } catch (e) {
    Object.assign(report, { pass: false, error: String(e) });
  }
  Object.assign(report, { elapsedMs: Date.now() - start });
  console.log(JSON.stringify(report));
  return report;
}
const requested = process.argv.slice(2).filter((arg) => arg !== "--fresh");
const models = requested.length ? requested : fleetModels;
const results = await Promise.all(
  models.map(async (m) => {
    const rows = [];
    for (const c of cases) rows.push(await trial(m, c));
    return rows;
  }),
);
await writeFile(
  fresh
    ? "docs/visual-checks/fresh-trials.json"
    : "docs/visual-checks/model-trials.json",
  JSON.stringify({ date: new Date(), results: results.flat() }, null, 2) + "\n",
);
if (!results.some((rows) => rows.every((r) => r.pass))) process.exitCode = 1;
