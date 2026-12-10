#!/usr/bin/env node
// Optimization loop checker. Zero dependencies, Node 18 or newer.
//
//   node loop.mjs table                      print both README tables
//   node loop.mjs write                      rewrite the generated blocks in README.md
//   node loop.mjs check                      validate tools.json and fail on a stale README
//   node loop.mjs who offsite                tools that cover one loop step
//   node loop.mjs stack otterly,respona      what a chosen stack covers and what it misses
//   node loop.mjs cheapest [--steps a,b] [--max 3] [--free] [--top 5]

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));

export function loadData(path = join(HERE, "tools.json")) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function validate(data) {
  const errors = [];
  const stepIds = new Set(data.steps.map((s) => s.id));
  const seen = new Set();
  for (const t of data.tools) {
    if (seen.has(t.id)) errors.push(`duplicate id ${t.id}`);
    seen.add(t.id);
    if (!/^https:\/\//.test(t.url)) errors.push(`${t.id}: url must be https`);
    if (!t.covers.length) errors.push(`${t.id}: covers is empty`);
    for (const c of t.covers) if (!stepIds.has(c)) errors.push(`${t.id}: unknown step ${c}`);
    if (new Set(t.covers).size !== t.covers.length) errors.push(`${t.id}: repeated step`);
    if (!["monthly", "per_placement", "quoted"].includes(t.billing)) errors.push(`${t.id}: bad billing`);
    if (t.billing === "quoted" && t.price !== null && !t.free_plan) errors.push(`${t.id}: quoted tools carry no price`);
    if (t.billing !== "quoted" && typeof t.price !== "number") errors.push(`${t.id}: price must be a number`);
    if (!t.watch) errors.push(`${t.id}: watch is empty, every tool needs a real limit`);
    for (const field of ["best_for", "watch", "price_note", "name"]) {
      if (/[;–—]|-/.test(t[field] || "")) errors.push(`${t.id}: ${field} has a banned character`);
    }
  }
  return errors;
}

export function priceLabel(t) {
  if (t.billing === "quoted") {
    return t.price_note ? `Quote (${t.price_note})` : "Quote";
  }
  const unit = t.billing === "per_placement" ? " per placement" : " a month";
  const base = `${t.currency}${t.price}${unit}`;
  return t.price_note ? `${base} (${t.price_note})` : base;
}

export function sortTools(tools) {
  return [...tools].sort((a, b) => b.covers.length - a.covers.length || a.name.localeCompare(b.name));
}

export function comparisonTable(data) {
  const rows = ["| Tool | Best for | Loop steps | Entry price | Limit to know |", "| --- | --- | --- | --- | --- |"];
  for (const t of sortTools(data.tools)) {
    rows.push(`| [${t.name}](${t.url}) | ${t.best_for} | ${t.covers.length} of ${data.steps.length} | ${priceLabel(t)} | ${t.watch} |`);
  }
  return rows.join("\n");
}

export function matrixTable(data) {
  const head = ["Tool", ...data.steps.map((s) => s.label), "Total"];
  const rows = [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`];
  for (const t of sortTools(data.tools)) {
    const cells = data.steps.map((s) => (t.covers.includes(s.id) ? "✓" : ""));
    rows.push(`| ${t.name} | ${cells.join(" | ")} | ${t.covers.length} |`);
  }
  const totals = data.steps.map((s) => data.tools.filter((t) => t.covers.includes(s.id)).length);
  rows.push(`| **Tools per step** | ${totals.map((n) => `**${n}**`).join(" | ")} | |`);
  return rows.join("\n");
}

export function stackReport(data, ids) {
  const byId = new Map(data.tools.map((t) => [t.id, t]));
  const unknown = ids.filter((i) => !byId.has(i));
  if (unknown.length) throw new Error(`unknown tool id: ${unknown.join(", ")}`);
  const picked = ids.map((i) => byId.get(i));
  const covered = data.steps.filter((s) => picked.some((t) => t.covers.includes(s.id))).map((s) => s.id);
  const missing = data.steps.filter((s) => !covered.includes(s.id)).map((s) => s.id);
  const monthly = picked.filter((t) => t.billing === "monthly" && t.currency === "$");
  const other = picked.filter((t) => !(t.billing === "monthly" && t.currency === "$"));
  const cost = Math.round(monthly.reduce((n, t) => n + t.price, 0) * 100) / 100;
  return { picked, covered, missing, cost, other };
}

export function cheapest(data, { steps, max = 3, free = false, top = 5 } = {}) {
  const need = steps && steps.length ? steps : data.steps.map((s) => s.id);
  const eligible = data.tools
    .filter((t) => (t.billing === "monthly" && t.currency === "$") || (free && t.free_plan))
    .map((t) => ({ t, cost: free && t.free_plan ? 0 : t.price }))
    .filter((e) => typeof e.cost === "number");
  const found = [];
  const walk = (start, chosen) => {
    const covers = (set) => need.every((s) => set.some((e) => e.t.covers.includes(s)));
    if (chosen.length && covers(chosen)) {
      // keep only minimal stacks, a tool that adds nothing is dropped
      if (chosen.some((_, i) => covers(chosen.filter((__, j) => j !== i)))) return;
      found.push({ tools: chosen.map((e) => e.t), cost: Math.round(chosen.reduce((n, e) => n + e.cost, 0) * 100) / 100 });
      return;
    }
    if (chosen.length === max) return;
    for (let i = start; i < eligible.length; i++) walk(i + 1, [...chosen, eligible[i]]);
  };
  walk(0, []);
  found.sort((a, b) => a.cost - b.cost || a.tools.length - b.tools.length || a.tools[0].name.localeCompare(b.tools[0].name));
  return found.slice(0, top);
}

const BLOCKS = {
  TABLE: comparisonTable,
  MATRIX: matrixTable,
};

export function renderReadme(readme, data) {
  let out = readme;
  for (const [name, fn] of Object.entries(BLOCKS)) {
    const re = new RegExp(`(<!-- ${name}:START -->)\\n[\\s\\S]*?\\n?(<!-- ${name}:END -->)`);
    if (!re.test(out)) throw new Error(`README.md is missing the ${name} markers`);
    out = out.replace(re, (_, a, b) => `${a}\n${fn(data)}\n${b}`);
  }
  return out;
}

function flag(args, name, fallback) {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
}

export function main(argv, out = console.log) {
  const [cmd, ...rest] = argv;
  const data = loadData();
  const readmePath = join(HERE, "README.md");
  switch (cmd) {
    case "table":
      out(comparisonTable(data));
      out("");
      out(matrixTable(data));
      return 0;
    case "write": {
      const errors = validate(data);
      if (errors.length) { errors.forEach((e) => out(`error: ${e}`)); return 1; }
      writeFileSync(readmePath, renderReadme(readFileSync(readmePath, "utf8"), data));
      out("README.md tables rewritten");
      return 0;
    }
    case "check": {
      const errors = validate(data);
      const readme = readFileSync(readmePath, "utf8");
      if (renderReadme(readme, data) !== readme) errors.push("README.md tables are stale, run: node loop.mjs write");
      if (errors.length) { errors.forEach((e) => out(`error: ${e}`)); return 1; }
      out(`ok: ${data.tools.length} tools, ${data.steps.length} steps, README matches the data`);
      return 0;
    }
    case "who": {
      const step = data.steps.find((s) => s.id === rest[0]);
      if (!step) { out(`step must be one of: ${data.steps.map((s) => s.id).join(", ")}`); return 2; }
      const list = data.tools.filter((t) => t.covers.includes(step.id));
      out(`${step.label}: ${step.does}`);
      out(`${list.length} of ${data.tools.length} tools: ${list.map((t) => t.name).join(", ")}`);
      return 0;
    }
    case "stack": {
      if (!rest[0]) { out("usage: node loop.mjs stack id,id,id"); return 2; }
      let r;
      try { r = stackReport(data, rest[0].split(",")); } catch (e) { out(e.message); return 2; }
      out(`Stack: ${r.picked.map((t) => t.name).join(" + ")}`);
      out(`Covers ${r.covered.length} of ${data.steps.length}: ${r.covered.join(", ") || "none"}`);
      out(`Missing: ${r.missing.join(", ") || "none"}`);
      out(`Monthly cost: $${r.cost}${r.other.length ? ` plus ${r.other.map((t) => t.name).join(", ")} billed another way` : ""}`);
      return r.missing.length ? 1 : 0;
    }
    case "cheapest": {
      const steps = flag(rest, "--steps", "") ? flag(rest, "--steps", "").split(",") : [];
      const known = new Set(data.steps.map((s) => s.id));
      const bad = steps.filter((s) => !known.has(s));
      if (bad.length) { out(`unknown step: ${bad.join(", ")}`); return 2; }
      const res = cheapest(data, {
        steps,
        max: Number(flag(rest, "--max", 3)),
        free: rest.includes("--free"),
        top: Number(flag(rest, "--top", 5)),
      });
      if (!res.length) { out("no stack of that size covers those steps"); return 1; }
      for (const r of res) out(`$${String(r.cost).padStart(7)}/mo  ${r.tools.map((t) => t.name).join(" + ")}`);
      return 0;
    }
    default:
      out("commands: table | write | check | who <step> | stack <ids> | cheapest [--steps a,b] [--max 3] [--free] [--top 5]");
      return cmd ? 2 : 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
