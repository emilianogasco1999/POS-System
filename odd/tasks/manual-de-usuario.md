# Manual de usuario (producto) con capturas numeradas
Objetivo: dos manuales en Markdown dentro de `docs/manual/`, sin información técnica, para demo a clientes y para el equipo (devs, PO, PM, scrum). Rama: main. Verificación: revisión visual de cada captura y de los enlaces.

## Specs
- S1 "Necesito armar una documentacion en formato word o markdown con imagenes. Esta documentacion va a servir como manual de usuario." → Markdown (decidido: opción 1), imágenes en `docs/manual/img/`.
- S2 "Debe contener informacion sobre el sistema (producto), plan (detalles), costos, roles posibles, configuraciones, etc." Costos: solo $50.000 (Estándar) y $70.000 (Premium) por mes; "No, solo esos costos. De momento no contamos con hardware ni impresoras ni comisiones por mercado pago, ni nada".
- S3 "No tiene que tener informacion tecnica, solo informacion a nivel producto".
- S4 "Podriamos crear 2 archivos. 1. Superadmin y todas las funciones, mas descripcion del plan. 2. Bar estandar y premium, definicion y caracteristicas del plan, separando cada funcionalidad y dejando en claro a que corresponde y que hace cada funcion".
- S5 "solo capturas, sin embargo necesito que las capturas esten enumeradas o se identifiquen los paso a paso de lo que se tiene que hacer, te recuerdo que es un manual y el usuario necesita saber qeu hacer o donde presionar" → círculos numerados sobre cada captura, iguales a los pasos del texto.
- S6 "La idea es poder presentar todos los flujos disponibles o acciones".
- Decisiones: escritorio como base y celular en los flujos donde importa (carta QR, Caja); datos de los bares de demo existentes ("La Esquina Cervecería" Estándar, "Tano Bar Demo" Premium), completados con datos creíbles solo en la base de desarrollo.

## Tasks
- [x] T1 · S5,S6 · preparar datos de demo y helper de capturas con círculos numerados · commit: —
- [x] T2 · S2,S4 · manual del superadmin (`docs/manual/superadmin.md`) · commit: —
- [x] T3 · S2,S4 · manual del bar: producto, planes, costos, roles, configuración y funciones Estándar · commit: —
- [x] T4 · S4 · funciones Premium (mesas, cuentas, división, comandas) · commit: —
- [x] T5 · S6 · capturas de celular (carta QR, Caja) · commit: —
- [x] T6 · cierre: índice `docs/manual/README.md`, revisión de enlaces e imágenes · commit: —

## Log
- L1 (2026-12-14) usuario: "excelente. Necesito armar una documentacion en formato word o markdown con imagenes. Esta documentacion va a servir como manual de usuario. Debe contener informacion sobre el sistema (producto), plan (detalles), costos, roles posibles, configuraciones, etc. Este manual de usuario va a ser utilizado por el equipo de desarrolladores, po, pm, scrum, etc y tambien el cliente o las personas interesadas por este sistemas. No tiene que tener informacion tecnica, solo informacion a nivel producto, ademas, necesito que contenga capturas o videos sobre los flujos o acciones que se realizan. Esto se utilizara para poder hacer una demo a un cliente. Necesito que analisemos esto y me consultes todo lo que necesites antes de armarlo. Dentro de la carpeta docs/manual crearemos los archivos necesarios. La idea es poder presentar todos los flujos disponibles o acciones"
- L2 usuario: formato "1" (Markdown); 2 archivos (superadmin / bar); solo capturas numeradas; escritorio + celular donde importa; datos de los bares de demo existentes.
- L3 usuario: costos "No, solo esos costos. De momento no contamos con hardware ni impresoras ni comisiones por mercado pago, ni nada". Nota: el ticket se imprime desde el navegador (cualquier impresora o "guardar como PDF"); no hay impresora propia.

- 2026-12-14: docs/manual/{README,bar,superadmin}.md written; 66 annotated screenshots in docs/manual/img. Known leftover: superadmin list screenshot shows dev test tenants (Verify Uno/Dos, Bar E2E Prueba).
