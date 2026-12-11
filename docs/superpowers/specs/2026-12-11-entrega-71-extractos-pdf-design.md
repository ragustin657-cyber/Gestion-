# Entrega 71 — Extractos bancarios en PDF (pendiente 27)

## Intención
Muchos bancos entregan el resumen de cuenta solo en PDF. Hoy la conciliación importa CSV o XLSX, así que el usuario tiene que pasar el PDF a planilla a mano. Esta entrega suma el PDF como un tipo de archivo más del formato de extracto, con las mismas columnas, el mismo control de duplicados y las mismas reglas que los otros tipos. El usuario pidió ir lo más rápido posible y autorizó a decidir el alcance (*Decisión mía*).

## Enfoques considerados
1. **Texto del PDF con posiciones, armado en filas y columnas** (elegido). Se usa `pdf2json`, que es JavaScript puro, tiene build CommonJS y devuelve cada texto con su posición. Los textos se agrupan en renglones por su altura y en columnas por su posición horizontal, y el resultado pasa por el intérprete existente.
2. OCR de PDFs escaneados: requiere binarios nativos (tesseract), es lento y poco confiable con importes. Queda fuera.
3. Mandar el texto plano sin posiciones: las columnas vacías (débito o crédito) correrían los índices.

## Diseño
- `TipoArchivoExtracto` gana `PDF`. En el formato, `separador` y `hoja` no se usan y `filaInicio` se ignora.
- `leerPdf(buf)` devuelve `Celda[][]`:
  1. Lee los textos de todas las páginas.
  2. Agrupa en renglones los textos que están a la misma altura (tolerancia de 0,3 unidades), cada página por separado y en orden.
  3. Ordena cada renglón por x y une los textos contiguos de una misma celda (separación menor a 0,6 unidades).
  4. **Columnas:** toma como anclas las x de inicio de las celdas de los renglones con más celdas (la mediana por índice). Cada celda va a la columna del ancla más cercana. Así una columna vacía (débito o crédito) no corre a las demás.
- Un renglón sin fecha válida en la columna de fecha (encabezados, pies, totales, «Saldo anterior») se omite sin error. Al final sale una advertencia: «Se omitieron N renglones del PDF sin fecha».
- Un archivo que no empieza con `%PDF` da 400 «El archivo no es PDF». Un PDF sin texto (escaneado) da 400 «El PDF no tiene texto: puede ser una imagen escaneada».
- Modelo `GENERICO_PDF`: fecha; concepto; referencia; débito; crédito; saldo, con la columnas 1 a 6 en DEBITO_CREDITO.
- Web: opción «PDF» en el tipo de archivo. Para PDF se ocultan separador y hoja.
- Tests:
  - API: un PDF generado con pdfkit (tres movimientos, encabezado y pie, una columna de débito vacía) se importa con los importes correctos.
  - API: un PDF sin texto da 400, un CSV declarado como PDF da 400, y los duplicados se tratan igual que en CSV.
  - Web: el selector ofrece PDF y oculta los campos que no aplican.
  - E2E: no se agrega. El flujo de importación ya tiene e2e y el formato se cubre en la API.

## No incluido
OCR, PDFs con contraseña y descripciones que siguen en el renglón siguiente (quedan como renglones sin fecha omitidos).
