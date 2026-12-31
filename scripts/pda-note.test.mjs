import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

const base = new URL(existsSync(new URL("../web/pda.js", import.meta.url)) ? "../web/" : "../", import.meta.url);

// Minimal form model. Rebuild fields from the rendered HTML so a lost note fails the test.
function pdaScreen(records = new Map()) {
  const inputs = {};
  const root = {
    set innerHTML(html) {
      this.html = html;
      inputs["#note"] = {value: html.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/)?.[1] ?? ""};
      inputs["#confirm-barcode"] = {value: ""};
      inputs["#confirmed"] = {checked: false};
    }
  };
  const storage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value)
  };
  const context = vm.createContext({
    localStorage: storage,
    document: {
      querySelector: key => key === "#pda-root" ? root : inputs[key] ?? null,
      querySelectorAll: () => [], addEventListener() {}
    },
    window: {addEventListener() {}, scrollTo() {}}
  });
  for (const file of ["data.js", "pda-core.js", "pda.js"]) {
    vm.runInContext(readFileSync(new URL(file, base), "utf8"), context, {filename: file});
  }
  const api = vm.runInContext("({openItem, act, ui, status: () => PDA.getStatus(data,ui.itemId), events: () => data[ui.itemId]?.history})", context);
  return {...api, root, inputs, storage};
}

test("메모 저장 후 재입력 없이 같은 품목을 재검증하고 완료한다", () => {
  const p = pdaScreen();
  p.openItem("OB-00022");
  p.act("start");
  p.inputs["#note"].value = "상품과 수량 확인";
  p.inputs["#confirm-barcode"].value = "8800000001005";
  p.inputs["#confirmed"].checked = true;
  p.act("note");
  assert.equal(p.inputs["#note"].value, "상품과 수량 확인");
  assert.equal(p.inputs["#confirm-barcode"].value, "8800000001005");
  assert.equal(p.inputs["#confirmed"].checked, true);
  p.act("complete");
  assert.equal(p.status(), "DONE");
  assert.equal(p.events().at(-1).note, "상품과 수량 확인");
  assert.equal(p.events().length, 3);
});

test("재방문 시 같은 주문에서도 품목별 마지막 메모만 복원한다", () => {
  const records = new Map();
  const a = pdaScreen(records);
  a.openItem("OB-00044");
  a.act("start");
  for (const note of ["최초 확인", "수량 일치\n처리 대기"]) {
    a.inputs["#note"].value = note;
    a.act("note");
  }
  a.openItem("OB-00046");
  a.act("start");
  assert.equal(a.inputs["#note"].value, "");
  a.inputs["#note"].value = "A&B <확인>";
  a.act("note");
  assert.equal(a.inputs["#note"].value, "A&amp;B &lt;확인&gt;");
  const b = pdaScreen(records);
  b.openItem("OB-00044");
  assert.equal(b.inputs["#note"].value, "수량 일치\n처리 대기");
  assert.equal(b.inputs["#confirm-barcode"].value, "");
  assert.equal(b.inputs["#confirmed"].checked, false);
});

test("저장한 메모가 있어도 잘못된 바코드, 미확인, 빈 메모는 완료할 수 없다", () => {
  const p = pdaScreen();
  p.openItem("OB-00022");
  p.act("start");
  p.inputs["#note"].value = "상품 확인";
  p.act("note");
  for (const [scan, checked, note] of [
    ["000", true, "상품 확인"], ["8800000001005", false, "상품 확인"],
    ["8800000001005", true, "   "]
  ]) {
    p.inputs["#confirm-barcode"].value = scan;
    p.inputs["#confirmed"].checked = checked;
    p.inputs["#note"].value = note;
    p.act("complete");
    assert.equal(p.status(), "WORKING");
    assert.ok(p.ui.error);
    assert.equal(p.events().length, 2);
  }
});

test("브라우저 저장에 실패하면 입력을 보존하고 성공 이력을 만들지 않는다", () => {
  const p = pdaScreen();
  p.openItem("OB-00022");
  p.act("start");
  p.storage.setItem = () => { throw Error("quota"); };
  p.inputs["#note"].value = "입력 유지";
  p.act("note");
  assert.equal(p.inputs["#note"].value, "입력 유지");
  assert.equal(p.events().length, 1);
  assert.match(p.ui.error, /저장/);
  assert.equal(p.ui.message, "");
});
