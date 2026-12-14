# PLAN TÉCNICO — IA grabada compartida para los e2e (ai-core + sharedlib)

> Estado: **⏳ F1 ✅ publicada (sharedlib 0.12.75, ai-core 0.1.12); F2 consultor ✅ LOCAL; F6 consultor ✅ TEST (14-dic-2026, B&F); pendientes F3 web, F4 platform/voz, F5 aviso a Redactor.** Encargo de Carles («la IA grabada debería estar en ai-core»), con el
> visto bueno de Rendimiento después de validar el diseño de Redactor en TEST (833ad49: 3 tandas, 0 fallidos, 0
> «sin-contexto»; las llamadas a Gemini bajaron de 323 a 258 y luego a 55). LOCAL → TEST lo coordina Rendimiento; TEST
> y PROD necesitan el OK de Carles en el chat de B&F.

## 1. Regla (la misma que en Redactor)

En un entorno **con almacén** (`IA_GRABADA_DIR` en LOCAL, `IA_GRABADA_GCS` en TEST), cuando la petición es de un
usuario de los e2e (`@e2e-shared.local`, `@e2e-cat.local`):
- **sin** `x-e2e-con-ia: 1` → se usa la respuesta grabada. Si no la hay, Gemini, se graba y se escribe
  `[ia-grabada] grabada nueva`;
- **con** la cabecera → Gemini en todo, y se regraba.

**PROD no tiene almacén ⇒ es inerte por construcción**: no hay contexto, no se lee ni se escribe nada y no hay log.
Cada llamada que va a Gemini sin grabar en un entorno con almacén deja `[ia-grabada] sin-contexto`, para contar fugas.
La clave es el sha256 de (modelo, cuerpo), quitando antes lo que cambia entre pasadas.

## 2. Diseño

- **ai-core `./ia-grabada`**: la lógica de Redactor sin nada de la app. Incluye la clave, el modo, el almacén (carpeta
  o GCS mediante `sharedlib/storage`), las cabeceras y `crearIaGrabada({ leerContexto })`. Cada app inyecta cómo leer
  su petición (cookie JWT, Bearer, `x-e2e-usuario`, `X-User-Id`+`X-Org-Id`).
- **sharedlib `vertexRequest`**: consulta un interceptor registrado en `globalThis` (Next copia sharedlib en cada
  chunk, así que un registro en el ámbito del módulo no lo verían las demás copias; es la lección de P2b del pool de
  Prisma). Solo intercepta los POST con cuerpo que no sean streaming ni `cachedContents`.
- **Lo que el transporte no ve**: el streaming (consultor `vertex-stream`) lee y graba en su propia llamada, y las cachés
  de contexto (`createPdfCache`) devuelven null cuando el modo no es `real`.
- **Lecciones de Redactor**: nada de `AsyncLocalStorage.enterWith` dentro de funciones async. El contexto se lee de la
  petición en curso y se propaga por cabecera en las llamadas a sí misma.

## 3. Fases

| Fase | Qué | Estado |
|---|---|---|
| F1 | ai-core 0.1.12 `ia-grabada` + sharedlib 0.12.75 con el interceptor, con tests | ✅ 14-dic, publicados (b0a19b5) |
| F2 | consultor: registro en `instrumentation`, `vertex-stream`, `createPdfCache`, playwright `x-e2e-con-ia` | ✅ 14-dic a371bfa0 + compose 4957e20; e2e LOCAL 113/0 (57 reutilizadas, 1 nueva) |
| F3 | web: recepción (anónima, se detecta por la org e2e) y creador | ⏸ |
| F4 | platform `/internal/{ocr,tts,transcribe}`: sin la señal no corren para los e2e (como Redactor); voz-humo de notaria igual | ⏸ |
| F5 | Redactor pasa a usar ai-core (lo hace la sesión Redactor) | ⏸ |
| F6 | TEST: apps.json `IA_GRABADA_GCS` stg por app, e2e en 3 tandas midiendo con Rendimiento | ✅ 14-dic consultor (platform 0212bd5, rev. test 00797-w25): tanda 1 111/0, 54 grabadas + 3 reutilizadas, 332 s; tanda 2 111/0, 57 reutilizadas, 0 nuevas, 152 s; Monitoring 18:40–18:45Z: 2 llamadas a Gemini en todo el proyecto. PROD sin IA_GRABADA_* (00624-vlr). Resto de apps según F3/F4 |
