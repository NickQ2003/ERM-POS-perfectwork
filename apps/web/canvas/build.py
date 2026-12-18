from pathlib import Path
p=Path(__file__).resolve().parent
scripts=''.join('<script>'+(p/name).read_text()+'</script>' for name in ('model.js','terms.js','app.js'))
h='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>PerfectWork · Supercupos | Demo administrativa</title><style>'+ (p/'style.css').read_text()+'</style></head><body><div id="app"></div><dialog id="modal" aria-label="Formulario de operación"></dialog>'+scripts+'</body></html>'
(p/'PerfectWork_Demo.html').write_text(h)
