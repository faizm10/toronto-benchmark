import { test } from "node:test";
import assert from "node:assert/strict";
import { bearing, publicMapsKey, tileCredits } from "./google.js";

const good = "AIza" + "x".repeat(35);

test("the Google Maps key reaches the browser only when well formed and not the Gemini key", () => {
  assert.equal(publicMapsKey({}), "");
  assert.equal(publicMapsKey({ NEXT_PUBLIC_GOOGLE_MAPS_KEY: ` ${good} ` }), good);
  assert.equal(publicMapsKey({ NEXT_PUBLIC_GOOGLE_MAPS_KEY: "sk-secret" }), "");
  assert.equal(publicMapsKey({ NEXT_PUBLIC_GOOGLE_MAPS_KEY: good + "," + good }), "");
  assert.equal(publicMapsKey({ NEXT_PUBLIC_GOOGLE_MAPS_KEY: good, GOOGLE_GENERATIVE_AI_API_KEY: good }), "");
});

test("tile credits are split on semicolons and ordered by how often they appear", () => {
  const tile = (copyright) => ({ content: { gltf: { asset: { copyright } } } });
  const credits = tileCredits([tile("Google; Airbus"), tile("Google;Landsat / Copernicus"), tile("Google"), {}, tile("Airbus ;")]);
  assert.deepEqual(credits, ["Google", "Airbus", "Landsat / Copernicus"]);
  assert.deepEqual(tileCredits(undefined), []);
});

test("bearing points from a Street View position toward a station", () => {
  assert.equal(Math.round(bearing([-79.38, 43.64], [-79.38, 43.65])), 0);
  assert.equal(Math.round(bearing([-79.38, 43.64], [-79.37, 43.64])), 90);
  assert.equal(Math.round(bearing([-79.38, 43.65], [-79.38, 43.64])), 180);
});
