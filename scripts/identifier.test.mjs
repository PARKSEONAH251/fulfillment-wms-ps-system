import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

// The hosted checkout stores UI files under web/. The public repository keeps them at its root.
const base = new URL(existsSync(new URL("../web/app.js", import.meta.url)) ? "../web/" : "../", import.meta.url);
function fixture() {
  const content = {}, crumb = {};
  const context = vm.createContext({
    document: {
      querySelector: selector => ({"#content": content, "#crumb": crumb})[selector] ?? null,
      querySelectorAll: () => [],
      getElementById: () => null,
      addEventListener() {}
    },
    localStorage: {getItem: () => null},
    window: {addEventListener() {}, setInterval() {}, scrollTo() {}}
  });
  for (const file of ["data.js", "pda-core.js", "shipping.js", "tote-history.js",
                      "operations.js", "request-orders.js", "live-sim.js", "kpi.js", "app.js"]) {
    vm.runInContext(readFileSync(new URL(file, base), "utf8"), context, {filename: file});
  }
  return vm.runInContext("({root, state, shippingState, navigate, render, applyTrace, traceLookup})", context);
}

test("출고관리에서 5개 독립 폼과 품목별 이력을 표시하고 운송장 조건을 보존한다", () => {
  const {root, state, shippingState, navigate, render, applyTrace} = fixture();
  shippingState.tracking = "DEMO-TRK-00008";
  navigate("shipping");
  assert.match(root.innerHTML, /data-ship-mode="identifier"/);
  assert.match(root.innerHTML, /출고관리 결과 1건/);
  state.shippingMode = "identifier";
  render();
  for (const field of ["barcode", "sku", "outSku", "tote", "id"]) {
    assert.ok(root.innerHTML.includes('id="query-' + field + '"'));
  }
  applyTrace("barcode", "8800000001001");
  assert.match(root.innerHTML, /상품 작업 행 43건/);
  assert.equal(root.innerHTML.match(/data-history-id=/g).length, 25);
  state.resultPage = 2;
  render();
  assert.equal(root.innerHTML.match(/data-history-id=/g).length, 18);
  applyTrace("outSku", "OUT-SKU-00022");
  assert.equal(state.resultPage, 1);
  assert.match(root.innerHTML, /상품 작업 행 1건/);
  assert.match(root.innerHTML, /data-history-id="OB-00022"/);
  applyTrace("sku", "OB-00022");
  assert.match(root.innerHTML, /상품 작업 행 0건/);
  state.shippingMode = "tracking";
  render();
  assert.match(root.innerHTML, /출고관리 결과 1건/);
  assert.match(root.innerHTML, /value="DEMO-TRK-00008"/);
});

test("식별자는 정확히 일치해야 하며 같은 토트의 세 가지 표기를 지원한다", () => {
  const {traceLookup} = fixture();
  assert.equal(traceLookup("sku", " sku-1001 ").length, 43);
  assert.equal(traceLookup("id", "OB-00022").length, 1);
  assert.equal(traceLookup("id", "OB-0002").length, 0);
  assert.equal(traceLookup("barcode", "SKU-1001").length, 0);
  for (const tote of ["RORT-422", "TOTE-1022", "SIM-TOTE-RORT-001-001-422"]) {
    assert.deepEqual(Array.from(traceLookup("tote", tote), r => r.id),
                     ["OB-00006", "OB-00014", "OB-00022"]);
  }
});
