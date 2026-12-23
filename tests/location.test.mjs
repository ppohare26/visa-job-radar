import { test } from "node:test";
import assert from "node:assert/strict";
import { countriesOf, isRemote } from "../scanner/lib/location.mjs";

const cases = [
  ["San Francisco, CA", ["USA"]],
  ["New York, NY; London, UK", ["USA", "UK"]],
  ["Remote - US", ["USA"]],
  ["US, CA, Santa Clara", ["USA"]],
  ["O'Fallon, Missouri", ["USA"]],
  ["Indianapolis, IN", ["USA"]],
  ["Atlanta, Georgia", ["USA"]],
  ["Toronto, ON", ["Canada"]],
  ["Vancouver, British Columbia, Canada", ["Canada"]],
  ["London, United Kingdom", ["UK"]],
  ["Dublin, Ireland", ["Ireland"]],
  ["Berlin, Germany", ["Germany"]],
  ["Amsterdam", ["Netherlands"]],
  ["Remote (EMEA)", ["Europe (any)"]],
  ["Remote, Europe", ["Europe (any)"]],
  ["São Paulo, Brazil; New York, NY", ["USA"]],
  ["DE-Berlin-Trion Building", ["Germany"]],
  ["DE-Germany-Remote; Remote Germany", ["Germany"]],
  ["CA - San Jose", ["USA"]],
  ["Denver, CO - Hybrid", ["USA"]],
  ["Hybrid, in London office", ["UK"]],
];

const notTarget = [
  "Pune, IN", "Bengaluru, India", "Tel Aviv, IL", "Mexico City, Mexico", "Remote, Latin America",
  "Singapore", "Sydney, Australia", "Remote", "", "Bogotá, CO",
];

test("countriesOf finds target countries", () => {
  for (const [loc, want] of cases) assert.deepEqual(countriesOf(loc), want, loc);
});

test("countriesOf ignores places outside the USA, Canada, UK and Europe, including state-code look-alikes", () => {
  for (const loc of notTarget) assert.deepEqual(countriesOf(loc), [], loc);
});

test("isRemote", () => {
  assert.ok(isRemote("Remote - US"));
  assert.ok(isRemote("Anywhere in Canada"));
  assert.ok(!isRemote("Seattle, WA"));
});
