import { describe, it, expect } from 'vitest';
import { 
  parseBalancesFromMarkdown, 
  parseBalancesFromJson, 
  parseBalanceFile, 
  exportBalancesJson 
} from '../lib/balanceImporter';

describe('balanceImporter - Importación de Declaraciones Previas y Perfiles Fiscales', () => {
  const sampleMarkdown = `# Declaración Fiscal y Papel de Trabajo — Octubre 2026

**Régimen:** Personas Físicas con Actividades Empresariales y Profesionales (Honorarios / LISR Art. 106)  
**Criterio de Determinación:** Flujo de Efectivo (Efectivamente Cobrado y Pagado)  
**Fecha de Generación:** 23/11/2026

---

## 1. Resumen Ejecutivo de Determinación

| Impuesto | Base / Causado | Acreditamientos / Retenciones | Saldo a Pagar | Saldo a Favor |
| :--- | :--- | :--- | :--- | :--- |
| **ISR Provisional (Art. 106)** | MXN 14,320.46 | MXN 9,215.00 | **MXN 0.00** | MXN 0.00 |
| **IVA Definitivo** | MXN 482.76 | MXN 1,700.26 | **MXN 0.00** | **MXN 1217.50** |

---

## 2. Detalle de Cálculo ISR (Acumulativo LISR Art. 106)

* **Ingresos del Mes (Efectivamente Cobrados):** MXN 3,017.24
* **Ingresos Acumulados Anteriores:** MXN 110,361.00
* **Total Ingresos Acumulados al Periodo:** MXN 113,378.24
* **Deducciones Autorizadas del Mes:** MXN 10,884.78
* **Deducciones Acumuladas Anteriores:** MXN 88,173.00
* **Total Deducciones Acumuladas:** MXN 99,057.78
* **Base Gravable Acumulada:** MXN 14,320.46
* **Impuesto Determinado Art. 106:** MXN 582.24
* **Retenciones ISR Personas Morales (Acumuladas):** MXN 8,623.00
* **Pagos Provisionales de ISR Previos:** MXN 592.00
* **ISR a Pagar del Mes:** **MXN 0.00**

---

## 3. Detalle de Determinación de IVA

* **IVA Causado (16% sobre Ingresos Cobrados):** MXN 482.76
* **IVA Acreditable (Gastos Deducibles Pagados):** MXN 1,700.26
* **Retenciones de IVA efectivas:** MXN 0.00
* **IVA Neto Previo a Acreditamiento:** MXN -1,217.50
* **Saldo a Favor Anterior Aplicado:** MXN 0.00
* **IVA a Pagar Final:** **MXN 0.00**
* **Saldo a Favor de IVA Remanente para Siguiente Mes:** **MXN 6,543.50**
`;

  it('debe extraer correctamente los saldos acumulados de un reporte Markdown de mes previo', () => {
    const result = parseBalancesFromMarkdown(sampleMarkdown, 'Declaracion_Fiscal_2026_10.md');

    expect(result.metadata.source).toBe('markdown');
    expect(result.metadata.detectedYear).toBe(2026);
    expect(result.metadata.detectedMonth).toBe(10);

    expect(result.balances.previousIncome).toBe(113378.24);
    expect(result.balances.previousDeductions).toBe(99057.78);
    expect(result.balances.previousWithheldIsr).toBe(8623.00);
    expect(result.balances.previousProvisionalPayments).toBe(592.00);
    expect(result.balances.previousVatFavorableBalance).toBe(6543.50);
  });

  it('debe sumar el ISR a pagar del mes a los pagos provisionales al transferir saldos', () => {
    const mdWithIsrToPay = sampleMarkdown.replace('* **ISR a Pagar del Mes:** **MXN 0.00**', '* **ISR a Pagar del Mes:** **MXN 450.50**');
    const result = parseBalancesFromMarkdown(mdWithIsrToPay);
    expect(result.balances.previousProvisionalPayments).toBe(1042.50); // 592 + 450.50
  });

  it('debe parsear un archivo JSON exportado previamente', () => {
    const jsonStr = JSON.stringify({
      year: 2026,
      month: 10,
      historicalBalances: {
        previousIncome: 150000,
        previousDeductions: 80000,
        previousWithheldIsr: 15000,
        previousProvisionalPayments: 1200,
        previousVatFavorableBalance: 4500,
      },
    });

    const result = parseBalancesFromJson(jsonStr, 'mi_perfil.json');
    expect(result.metadata.source).toBe('json');
    expect(result.balances.previousIncome).toBe(150000);
    expect(result.balances.previousDeductions).toBe(80000);
    expect(result.balances.previousWithheldIsr).toBe(15000);
    expect(result.balances.previousProvisionalPayments).toBe(1200);
    expect(result.balances.previousVatFavorableBalance).toBe(4500);
  });

  it('debe exportar e importar de forma simétrica vía parseBalanceFile', () => {
    const originalBalances = {
      previousIncome: 200000,
      previousDeductions: 100000,
      previousWithheldIsr: 20000,
      previousProvisionalPayments: 500,
      previousVatFavorableBalance: 3200,
    };

    const exported = exportBalancesJson(originalBalances, 2026, 11);
    const parsed = parseBalanceFile(exported, 'sat_perfil_fiscal_2026_11.json');

    expect(parsed.balances).toEqual(originalBalances);
    expect(parsed.metadata.detectedYear).toBe(2026);
    expect(parsed.metadata.detectedMonth).toBe(11);
  });
});
