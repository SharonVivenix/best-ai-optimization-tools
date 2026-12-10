import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadData, validate, stackReport, cheapest, renderReadme, priceLabel } from "../loop.mjs";

const data = loadData();

test("the dataset passes validation", () => {
  assert.deepEqual(validate(data), []);
});

test("every loop step is covered by at least one tool", () => {
  for (const s of data.steps) {
    assert.ok(data.tools.some((t) => t.covers.includes(s.id)), `no tool covers ${s.id}`);
  }
});

test("stackReport lists covered and missing steps", () => {
  const r = stackReport(data, ["otterly", "respona"]);
  assert.deepEqual(r.covered, ["track", "benchmark", "gaps", "onsite", "offsite"]);
  assert.deepEqual(r.missing, ["prompts", "prove"]);
  assert.equal(r.cost, 29);
  assert.deepEqual(r.other.map((t) => t.id), ["respona"]);
});

test("stackReport rejects an unknown id", () => {
  assert.throws(() => stackReport(data, ["nope"]), /unknown tool id/);
});

test("cheapest only returns stacks that cover the request and carry no spare tool", () => {
  const need = data.steps.map((s) => s.id);
  const res = cheapest(data, { steps: need, max: 3, top: 20 });
  assert.ok(res.length > 0);
  for (const r of res) {
    const covers = (list) => need.every((s) => list.some((t) => t.covers.includes(s)));
    assert.ok(covers(r.tools));
    r.tools.forEach((_, i) => assert.ok(!covers(r.tools.filter((__, j) => j !== i)), "redundant tool"));
  }
  const costs = res.map((r) => r.cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
});

test("per placement and quoted tools never enter the monthly search", () => {
  const res = cheapest(data, { steps: ["offsite"], max: 1, top: 20 });
  const ids = res.flatMap((r) => r.tools.map((t) => t.id));
  assert.ok(!ids.includes("respona"));
  assert.ok(!ids.includes("xlr8"));
});

test("the free flag lets free plans count as zero", () => {
  const res = cheapest(data, { steps: ["prove"], max: 1, free: true, top: 20 });
  assert.equal(res[0].cost, 0);
});

test("price labels read as plain words", () => {
  const t = (id) => data.tools.find((x) => x.id === id);
  assert.match(priceLabel(t("aiclicks")), /^\$59 a month/);
  assert.match(priceLabel(t("respona")), /per placement/);
  assert.match(priceLabel(t("xlr8")), /^Quote/);
});

test("README generated blocks match the data", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.equal(renderReadme(readme, data), readme);
});
