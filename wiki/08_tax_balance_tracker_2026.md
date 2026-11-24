# 08 — Plantilla de Control y Arrastre de Saldos Fiscales Acumulados (`sat-fiscal-toolkit`)

**Contribuyente de Ejemplo:** CONTRIBUYENTE EJEMPLO  
**RFC Genérico:** `XAXX010101000`  
**Régimen:** Personas Físicas con Actividades Empresariales y Servicios Profesionales  
**Ejercicio Fiscal:** 2026  

Este documento ilustra la metodología oficial de control mes con mes para los ingresos, deducciones, retenciones y saldos a favor conforme a la Ley del Impuesto sobre la Renta (LISR Art. 106) y la Ley del Impuesto al Valor Agregado (LIVA Art. 1-B y 5).

> **Nota de Privacidad y Open Source:**  
> Por seguridad y confidencialidad fiscal, los saldos y números de operación reales del contribuyente se resguardan de forma privada en el almacenamiento local (`localStorage` de la aplicación web o `data/private/balances.json` en local) y nunca se suben al repositorio público.

---

## 📈 1. Estructura de la Tabla Maestra de Acumulados (Ejemplo Ilustrativo)

| Periodo | Ingresos del Mes (PUE) | Ingresos Acumulados | Deducciones del Mes (PUE) | Deducciones Acumuladas | Base Gravable Acumulada | ISR Causado Acumulado | Retenciones ISR Acumuladas | Pagos Prov. Previos | ISR Pagado en el Mes | Saldo a Favor IVA del Mes | Saldo a Favor IVA Acumulado | Núm. de Operación SAT | Estatus |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Ene-Ago** | — | $100,000 | — | $80,000 | $20,000 | — | $8,000 | $500 | — | — | $5,000.00 | *Ejemplo* | ✅ Presentado |
| **09 (Sep)** | $3,000 | $103,000 | $6,000 | $86,000 | $17,000 | $800 | $8,000 | $500 | **$0** | **$500.00** | **$5,500.00** | `260000000001` | ✅ Presentado |
| **10 (Oct)** | $3,000 | $106,000 | $10,000 | $96,000 | $10,000 | $300 | $8,000 | $500 | **$0** | **$1,200.00** | **$6,700.00** | `260000000002` | ✅ Presentado |
| **11 (Nov)** | *Por procesar* | *Base: $106,000* | *Por procesar* | *Base: $96,000* | *Pendiente* | *Pendiente* | *Base: $8,000* | *Base: $500* | *Pendiente* | *Pendiente* | *Base: $6,700.00* | *Pendiente* | ⏳ En espera |

---

## 🎯 2. Cómo Configurar y Transferir tus Propios Saldos

Cualquier usuario de la herramienta puede gestionar sus saldos con total privacidad de tres formas:

1. **En la Aplicación Web (`https://merolhack.github.io/sat-fiscal-toolkit/`):**
   - Ir a la pestaña **Saldos Acumulados**.
   - **Opción Recomendada (1-Clic):** En la sección "Cargar Saldos de Periodo Previo", arrastra o selecciona el archivo Markdown generado en el mes anterior (`Declaracion_Fiscal_YYYY_MM.md`) o un respaldo JSON previo (`sat_perfil_fiscal.json`).
     - El motor de la app (`balanceImporter.ts`) detecta automáticamente:
       - `Total Ingresos Acumulados al Periodo` → Se convierte en `Ingresos Acumulados Anteriores`.
       - `Total Deducciones Acumuladas` → Se convierte en `Deducciones Acumuladas Anteriores`.
       - `Retenciones ISR Personas Morales (Acumuladas)` → Se convierte en `Retenciones ISR Acumuladas Previas`.
       - `Pagos Provisionales de ISR Previos` + `ISR a Pagar del Mes` → Se convierte en `Pagos Provisionales ISR Previos`.
       - `Saldo a Favor de IVA Remanente para Siguiente Mes` → Se convierte en `Saldo a Favor de IVA Anterior Acreditable`.
   - **Respaldo Portátil:** Puedes hacer clic en **Exportar Respaldo (.json)** para guardar tu perfil fiscal en tu computadora y trasladarlo a otros navegadores o dispositivos.
   - **Borrado Seguro:** Puedes hacer clic en **Borrar Datos** para purgar el `localStorage` local en cualquier momento.
   - **Captura Manual:** Si es tu primer mes del año, puedes capturar los importes manualmente y hacer clic en **Guardar en Navegador** (100% en `localStorage` del cliente).

2. **Por CLI en Python:**
   - Crear el archivo privado local `data/private/balances.json` (el cual está protegido en `.gitignore` para no subirse jamás a GitHub).
   - O pasar los parámetros por banderas de comando:
     ```bash
     python3 scripts/procesar_cfdi_mes.py \
       --year 2026 \
       --month 11 \
       --prev-income 106000.00 \
       --prev-deductions 96000.00 \
       --prev-ret-isr 8000.00 \
       --prev-payments 500.00 \
       --prev-vat-favorable 6700.00
     ```
