import { describe, expect, it } from "vitest";
import { computeSale, dispatchStatusFrom, paymentStatusFrom, saleBalance, saleNumber, validateDispatch, validatePayment } from "./wholesale";

const products = {
  a: { id: "a", reference: "CAD-01", name: "Cadena gucci 45 cm", price: "1850000", active: true },
  b: { id: "b", reference: "TOP-02", name: "Topos lisos", price: "420000", active: true },
  x: { id: "x", reference: "OLD", name: "Inactivo", price: "1", active: false },
};

describe("ventas mayoristas", () => {
  it("total = Σ cantidad × precio acordado, sin IVA", () => {
    const r = computeSale(
      [
        { productId: "a", quantity: "3", unitPrice: "1.850.000" },
        { productId: "b", quantity: "10", unitPrice: "400.000" },
      ],
      products,
    );
    expect(r.valid).toBe(true);
    expect(r.total.toString()).toBe("9550000");
    expect(r.pieces).toBe(13);
    expect(r.computed[1].priceChanged).toBe(true);
    expect(r.computed[0].priceChanged).toBe(false);
  });

  it("rechaza cantidades no enteras, precios con decimales y productos inactivos", () => {
    const r = computeSale(
      [
        { productId: "a", quantity: "1,5", unitPrice: "1000" },
        { productId: "b", quantity: "1", unitPrice: "1000,50" },
        { productId: "x", quantity: "1", unitPrice: "1000" },
      ],
      products,
    );
    expect(r.valid).toBe(false);
    expect(r.errors[0].quantity).toBeTruthy();
    expect(r.errors[1].unitPrice).toBeTruthy();
    expect(r.errors[2].productId).toBe("Producto inactivo");
    expect(computeSale([], products).globalErrors).toHaveLength(1);
  });

  it("saldo = total − abonos vigentes; los anulados no cuentan", () => {
    const b = saleBalance("9550000", [
      { amount: "3000000", status: "VIGENTE" },
      { amount: "500000", status: "ANULADO" },
    ]);
    expect(b.paid.toString()).toBe("3000000");
    expect(b.balance.toString()).toBe("6550000");
    expect(paymentStatusFrom("ACTIVA", "9550000", b.paid)).toBe("ABONADA");
    expect(paymentStatusFrom("ACTIVA", "9550000", "9550000")).toBe("PAGADA");
    expect(paymentStatusFrom("ACTIVA", "9550000", "0")).toBe("PENDIENTE");
    expect(paymentStatusFrom("ANULADA", "9550000", "0")).toBe("ANULADA");
  });

  it("un abono no puede superar el saldo ni tener decimales", () => {
    expect(validatePayment("3.000.000", "9550000")).toEqual({ amount: expect.anything() });
    expect("error" in validatePayment("9.550.001", "9550000")).toBe(true);
    expect("error" in validatePayment("0", "9550000")).toBe(true);
    expect("error" in validatePayment("100,5", "9550000")).toBe(true);
    expect("error" in validatePayment("1", "0")).toBe(true);
  });

  it("despacho parcial sin superar lo pendiente", () => {
    expect(validateDispatch({ i1: "2", i2: "" }, { i1: 3, i2: 10 }).lines).toEqual([{ saleItemId: "i1", quantity: 2 }]);
    expect(validateDispatch({ i1: "4" }, { i1: 3 }).errors.i1).toBe("Máximo 3");
    expect(validateDispatch({ i1: "0" }, { i1: 3 }).error).toBeTruthy();
    expect(dispatchStatusFrom("ACTIVA", [{ quantity: 3, dispatchedQty: 2 }])).toBe("PARCIAL");
    expect(dispatchStatusFrom("ACTIVA", [{ quantity: 3, dispatchedQty: 3 }])).toBe("DESPACHADA");
  });

  it("consecutivo de venta", () => {
    expect(saleNumber(1)).toBe("VM-000001");
  });
});
