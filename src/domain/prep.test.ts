import { describe, expect, it } from "vitest";
import { formatGrams } from "./grams";
import { describeChange, matchesSearch, noticeOutdated, noticeText, prepChanges, readiness, stageAfterPrep, validatePrep } from "./prep";

describe("alistamiento: reglas puras", () => {
  const piece = { categoryName: "Anillo", reference: "AN-214", description: "Anillo liso 18k", size: "7", fineness: "750", clientName: "Orfebrería Santa Fe", orderNumber: "PE-000001" };

  it("busca por referencia, categoría, talla, cliente y sin tildes", () => {
    expect(matchesSearch(piece, "AN-214")).toBe(true);
    expect(matchesSearch(piece, "an214")).toBe(true);
    expect(matchesSearch(piece, "214")).toBe(true);
    expect(matchesSearch(piece, "anillo talla 7")).toBe(true);
    expect(matchesSearch(piece, "orfebreria")).toBe(true);
    expect(matchesSearch(piece, "anillo talla 8")).toBe(false);
    expect(matchesSearch({ ...piece, size: "Varias" }, "anillo talla 7")).toBe(false);
    expect(matchesSearch(piece, "topos")).toBe(false);
    expect(matchesSearch(piece, "  ")).toBe(true);
  });

  it("valida cantidad contra lo que falta y el peso real", () => {
    expect(validatePrep({ quantity: "4", grams: "12,4" }, 6).ok).toBe(true);
    expect(validatePrep({ quantity: "7", grams: "12" }, 6).errors.quantity).toMatch(/Solo faltan 6/);
    expect(validatePrep({ quantity: "1", grams: "1" }, 0).errors.quantity).toMatch(/No quedan/);
    expect(validatePrep({ quantity: "1,5", grams: "1" }, 6).errors.quantity).toBeDefined();
    expect(validatePrep({ quantity: "1", grams: "" }, 6).errors.grams).toMatch(/peso real/);
    expect(validatePrep({ quantity: "1", grams: "0" }, 6).errors.grams).toBeDefined();
  });

  it("listo solo con todo lo pendiente separado; la etapa vuelve si se quita", () => {
    expect(readiness([{ pendingQty: 6, preparedQty: 6 }, { pendingQty: 4, preparedQty: 4 }]).ready).toBe(true);
    expect(readiness([{ pendingQty: 6, preparedQty: 6 }, { pendingQty: 4, preparedQty: 3 }])).toMatchObject({ ready: false, missing: 1 });
    expect(readiness([{ pendingQty: 0, preparedQty: 0 }]).ready).toBe(false);
    const ready = stageAfterPrep({ stage: "EN_PRODUCCION", stageBeforeReady: null }, true);
    expect(ready).toEqual({ stage: "LISTO", stageBeforeReady: "EN_PRODUCCION" });
    expect(stageAfterPrep(ready, false)).toEqual({ stage: "EN_PRODUCCION", stageBeforeReady: null });
    // Un Listo puesto a mano no se deshace solo.
    expect(stageAfterPrep({ stage: "LISTO", stageBeforeReady: null }, false).stage).toBe("LISTO");
  });

  it("sin cambios no hay diferencias; con cambios las lista todas", () => {
    const prepared = [
      { prepId: "p1", orderItemId: "i1", label: "Candongas CD-12 (línea 1)", quantity: 6, grams: "45" },
      { prepId: "p2", orderItemId: "i2", label: "Gucci GR-45 (línea 2)", quantity: 4, grams: "40" },
    ];
    const same = [
      { prepId: "p1", orderItemId: "i1", label: "", quantity: "6", grams: "45,0" },
      { prepId: "p2", orderItemId: "i2", label: "", quantity: "4", grams: "40" },
    ];
    expect(prepChanges(prepared, same)).toEqual([]);
    const changed = prepChanges(prepared, [
      { prepId: "p1", orderItemId: "i1", label: "", quantity: "5", grams: "44,8" },
      { prepId: "p2", orderItemId: "i2", label: "", quantity: "4", grams: "40", excluded: true },
      { orderItemId: "i3", label: "Topos TP-030 (línea 3)", quantity: "2", grams: "3" },
    ]);
    expect(changed.map((c) => c.kind)).toEqual(["CANTIDAD", "PESO", "NO_SE_ENTREGA", "AGREGADA"]);
    const g = (v: string) => formatGrams(v);
    expect(describeChange(changed[1], g)).toBe("Candongas CD-12 (línea 1): preparado 45,0 g → entregado 44,8 g");
  });

  it("arma el mensaje de aviso y detecta si cambió lo separado", () => {
    const text = noticeText("Joyería Aurora S.A.S.", "PE-000002", [
      { quantity: 6, categoryName: "Candongas", reference: "CD-12", grams: "45" },
      { quantity: 4, categoryName: "Gucci y rústica", reference: "GR-45", grams: "40" },
    ], (v) => formatGrams(v));
    expect(text).toBe("Hola, Joyería Aurora S.A.S.. Su pedido PE-000002 está listo en Gold Innovation: 6 Candongas CD-12 (45,0 g), 4 Gucci y rústica GR-45 (40,0 g). Total 10 piezas, 85,0 g. Puede pasar a recogerlo.");
    expect(noticeOutdated(null, ["a"])).toBe(false);
    expect(noticeOutdated(["a", "b"], ["b", "a"])).toBe(false);
    expect(noticeOutdated(["a", "b"], ["a"])).toBe(true);
  });
});
