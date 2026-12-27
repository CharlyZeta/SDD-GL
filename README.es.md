# SDD-GL — Desarrollo Guiado por Especificaciones: Gate/Loop

![SDD-GL Portada](assets/sdd-gl-cover.png)

[![npm](https://img.shields.io/npm/v/sdd-gl)](https://www.npmjs.com/package/sdd-gl)
[![Version](https://img.shields.io/badge/version-0.8.0-blue)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![MCP Protocol](https://img.shields.io/badge/MCP-Protocol%20Ready-purple)](mcp/sdd-gl-mcp-spec.md)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin-orange)](https://docs.claude.ai/code)
[![Stack](https://img.shields.io/badge/stack-agnostic-lightgrey)](#3-configuración-del-stack-recomendado)

🌐 **Idioma:** Español | [**Read in English 🇬🇧 (README.md)**](README.md)

**▶ [Demo en vivo del dashboard](https://charlyzeta.github.io/SDD-GL/)** · la CLI en 40 segundos: el Gate frena un spec incompleto y después el Loop reclama cada criterio y deja su evidencia.

![Demo de la CLI de SDD-GL: Gate, aprobación y Loop sobre un contrato de login con passkeys](assets/sdd-gl-demo.gif)

> *La especificación no es documentación: es el contrato de completitud.*

SDD-GL es un framework multiplataforma y herramienta compatible con el estándar Model Context Protocol (MCP) que implementa un proceso de desarrollo guiado por especificaciones (Spec-Driven Development), diseñado específicamente para **un solo desarrollador**. Proporciona gobernanza selectiva en **Claude Code**, **Google Antigravity CLI & IDE**, **Cursor**, **Windsurf**, **VS Code** y **Zed**. Resuelve un problema fundamental: al trabajar en solitario con IA, no es práctico revisar cada microiteración, pero tampoco se puede ceder el control total en las decisiones de diseño.

La solución consiste en un flujo de trabajo adaptativo y estructurado que determina cuándo se requiere intervención humana (Gate) y cuándo la IA puede operar de manera autónoma con total auditabilidad (Glass Box Loop).

---

## ¿Por qué SDD-GL?

Las herramientas de SDD tradicionales (como AIUP, Kiro o BMad) están diseñadas para equipos con múltiples roles: revisores, interesados (stakeholders) y varios encargados de validar cada fase. Para un desarrollador independiente, este modelo genera una fricción innecesaria al exigir su presencia constante en decisiones menores que la IA podría resolver autónomamente.

El extremo opuesto es igualmente problemático: ceder el control por completo genera código que no ha sido contrastado con ninguna especificación, perdiendo toda trazabilidad cuando ocurre un error.

**SDD-GL resuelve esta tensión mediante una distinción clara:**

- **Gate**: Si la especificación tiene decisiones de diseño pendientes, el proceso se detiene y espera la intervención humana.
- **Loop**: Una vez que la especificación está cerrada y aprobada, el proceso se ejecuta de manera autónoma hasta su finalización.

No se trata de "revisar absolutamente todo" ni de "otorgar autonomía ilimitada a la IA". Es gobernanza selectiva: la intervención humana ocurre exactamente cuando su criterio técnico aporta valor.


---

## Conceptos clave

### Las tres capas

```mermaid
graph LR
    subgraph Intent ["1. Intent (Modo GATE)"]
        spec["Especificación abierta<br/>• doc.md<br/>• Lógica<br/>• Revisión"]
    end

    subgraph Contract ["2. Contract (Transición)"]
        gate["HO-Gate<br/>(Aprobación humana)"]
    end

    subgraph Resolution ["3. Resolution (Modo LOOP)"]
        loop_agents["Ejecución autónoma<br/>• coder-agent<br/>• tester-agent<br/>• reviewer-agent"]
    end

    spec -->|Envía a aprobación| gate
    gate -->|Aprobado: Status APPROVED / Mode LOOP| loop_agents
    loop_agents -->|Ambigüedad detectada| spec

    style Intent fill:#f5f7fa,stroke:#cbd5e1,stroke-width:1px
    style Contract fill:#eff6ff,stroke:#bfdbfe,stroke-width:1px
    style Resolution fill:#f0fdf4,stroke:#bbf7d0,stroke-width:1px
```

* **Intent (Intención)**: Fase donde se construye la especificación. El `requirements-agent` y el `reviewer-agent` refinan el contrato sección por sección. En esta etapa nunca se genera código de la aplicación. El desarrollador revisa y valida el diseño antes de avanzar.
* **Contract (HO-Gate - Transición)**: El acto formal de aprobación humana. No consiste en una casilla de verificación automática; es el instante en el que el desarrollador valida que la especificación está completa, es consistente y resulta ejecutable. Este gesto inicia la ejecución del bucle autónomo.
* **Resolution (Resolución)**: Fase en la que los agentes trabajan de manera autónoma. El Loop infiere los criterios de finalización a partir del contrato y no se detiene hasta cubrirlos por completo. Si detecta algún aspecto no definido en la especificación, no realiza suposiciones: regresa a la fase de Gate y solicita definición.

---

### Los dos modos

```mermaid
flowchart TD
    start([Inicio /sdd-feature o /sdd-fix]) --> draft[Creación de Contract en DRAFT]
    draft --> gate[Modo GATE]
    
    subgraph Modo_Gate [Fase GATE: Validación del Contrato]
        gate --> req[requirements-agent<br/>Completa sección]
        req --> rev[reviewer-agent<br/>Valida consistencia]
    end
    
    rev -->|Contradicción detectada| amb[Registra en Ambiguity Log]
    amb --> gate
    
    rev -->|Contract consistente| ho[HO-GATE: Aprobación Humana]
    
    ho -->|Rechaza o Modifica| gate
    ho -->|sdd approve| loop[Modo LOOP: Ejecución Autónoma]
    
    subgraph Modo_Loop [Fase LOOP: Desarrollo y Pruebas]
        loop --> iter[coder + tester + reviewer<br/>Iteran sobre el Completion Map]
    end
    
    iter -->|Ambigüedad encontrada| amb
    iter -->|Todos los criterios cubiertos| resolved[RESOLVED]
    
    resolved -->|Nueva especificación / Siguiente ciclo| gate

    %% Estilos
    style start fill:#e2e8f0,stroke:#64748b,stroke-width:1px
    style draft fill:#f1f5f9,stroke:#cbd5e1,stroke-width:1px
    style gate fill:#fef3c7,stroke:#f59e0b,stroke-width:2px
    style ho fill:#dbeafe,stroke:#2563eb,stroke-width:2px
    style loop fill:#dcfce7,stroke:#16a34a,stroke-width:2px
    style resolved fill:#ecfdf5,stroke:#059669,stroke-width:2px
```

> [!IMPORTANT]
> **Gobernanza Adaptativa en Gate (`EXPRESS` vs `STRICT`)**:
> Para eliminar la *fatiga de revisión de specs*, SDD-GL v0.3.0 soporta dos modos de gobernanza:
> - **⚡ `GATE-EXPRESS`**: Utilizado automáticamente para correcciones de bugs (`FIX-XXXX`) y features atómicas. Genera todas las secciones y validaciones de consistencia en **1 solo paso** para una aprobación humana inmediata.
> - **🛡️ `GATE-STRICT`**: Reservado para features de dominio complejo (`FEAT-XXXX`) con múltiples entidades. Guía al desarrollador sección por sección a través de puntos de control de diseño progresivos.
> - **`MINI`**: Solo si se pide (`sdd new --mini`), para cambios chicos: una intención y de 1 a 4 criterios de aceptación. La aprobación, la huella, la evidencia y las capas static, security y arch son las mismas.

> [!NOTE]
> **Glass Box Loop (Telemetría y Auditoría Transparente)**:
> A diferencia de los agentes autónomos de tipo "caja negra", el Loop escribe un registro de auditoría de ejecución transparente para cada paso en `.sdd/runs/[ID]-[timestamp].md`. El desarrollador puede inspeccionar en tiempo real los archivos de contexto leídos, los diffs generados, las salidas del test runner, el conteo de reintentos y las justificaciones técnicas de cada decisión.

---

### El Completion Map (Mapa de Completitud)

Cuando el desarrollador aprueba el contrato, el Loop procesa la especificación e infiere los criterios de finalización de forma automática, sin requerir configuración manual por parte del usuario.

```markdown
COMPLETION MAP: FEAT-0001
# generado: 2026-10-02 18:30
# [item-id]|[layer]|[test-id]|[agent]|[status]
# Flujo Principal | functional | functional-tests:FEAT-0001-main | tester   | ❌
# Flujo Principal | static     | static-analysis:FEAT-0001-main  | verifier | ❌
# Flujo Principal | security   | security-scan:FEAT-0001-main    | verifier | ❌
# Flujo Principal | arch       | arch-guard:FEAT-0001-main       | verifier | ❌
# AF-01           | functional | unit-test:FEAT-0001-af01        | tester   | ❌
# BR-001          | functional | unit-test:FEAT-0001-br001        | tester   | ❌
# AC-001          | functional | assertion:FEAT-0001-ac001        | tester   | ❌
```

#### Tabla de Inferencia de Capas y Criterios

| Capa de Verificación | Propósito | Agente Encargado |
| :--- | :--- | :--- |
| **`functional`** | Pruebas unitarias, de integración y aserciones para flujos y reglas | `tester-agent` |
| **`static`** | Tipado estricto, análisis estático y reglas de linter | `verifier-agent` |
| **`security`** | Escaneo de vulnerabilidades, fuga de secretos y SAST | `verifier-agent` |
| **`arch`** | Cumplimiento de límites de arquitectura y `CONSTITUTION.md` | `verifier-agent` |

> [!TIP]
> El Loop no finaliza su ejecución hasta que todos los elementos distribuidos en las 4 capas de verificación del Completion Map se resuelvan satisfactoriamente (`✅`). Si ocurre un hallazgo acotado, el agente `solve-agent` intenta automáticamente una reparación rápida en $\le 3$ intentos.

---

### Interoperabilidad con Skills de Comportamiento Externas

Las skills globales de comportamiento (guías de estilo, perfiles "preguntá antes de actuar", mandatos de brevedad) suelen chocar con un Loop autónomo. SDD-GL lo resuelve con una capa aditiva `protocol/interop.md`:

* **Precedencia**: el protocolo SDD-GL siempre gana sobre una skill de comportamiento externa. Una skill no puede saltarse el Contract, el Completion Map, el registro Glass Box ni las métricas.
* **Enrutado de "preguntar"**: una pregunta inline durante el Loop se convierte en entrada de Ambiguity Log + `Mode: GATE` / `Status: DRAFT` + detención. Nunca se pregunta directo en medio del Loop.
* **Ancla de trazabilidad**: con un Contract en `APPROVED`, cada línea modificada se traza al Contract, no al pedido crudo ni a la interpretación de la skill.
* **Sin recortes**: el ceremonial del framework es parte de la tarea; las propuestas de simplificación quedan como notas para decisión humana.
* **Subordinación del cierre**: el resumen "qué omití" de una skill se subordina al `COMPLETION REPORT` oficial.

Sin skills de comportamiento activas, el Modo Interop es no-op: el comportamiento es idéntico al ciclo Gate/Loop normal.

---

## Beneficios Clave y Ventajas Tecnológicas

SDD-GL está diseñado para cerrar la brecha entre la velocidad de generación de código con IA y el rigor técnico de la ingeniería de software profesional. La arquitectura de SDD-GL brinda confiabilidad superior tanto para desarrolladores independientes como para equipos:

```mermaid
flowchart LR
    subgraph Gobernanza ["1. Gobernanza Selectiva"]
        G1["Gate Adaptativo<br/>(EXPRESS / STRICT)"]
        G2["Cero Alucinación de Specs"]
    end

    subgraph Calidad ["2. Verificación Multicapa AC/DC"]
        Q1["Capa Funcional (TDD)"]
        Q2["Capa Estática y Linters"]
        Q3["Capa de Seguridad (SAST)"]
        Q4["Constitución Arquitectónica"]
    end

    subgraph Auto_Reparacion ["3. Auto-Reparación Determinista"]
        H1["solve-agent"]
        H2["≤ 3 Iteraciones Acotadas"]
    end

    subgraph Telemetria ["4. Telemetría Viva y MCP"]
        T1["Protocolo Universal MCP"]
        T2["Dashboard Visual (Pages)"]
        T3["Auditoría Trazable (FPQR)"]
    end

    Gobernanza --> Calidad
    Calidad --> Auto_Reparacion
    Auto_Reparacion --> Telemetria

    style Gobernanza fill:#f8fafc,stroke:#64748b,stroke-width:1px
    style Calidad fill:#f0fdf4,stroke:#16a34a,stroke-width:1px
    style Auto_Reparacion fill:#eff6ff,stroke:#2563eb,stroke-width:1px
    style Telemetria fill:#faf5ff,stroke:#9333ea,stroke-width:1px
```

### 1. 🎯 Gobernanza Selectiva: Elimina Alucinaciones y la Fatiga de Revisión
- **El Problema**: Leer miles de líneas de código generado por LLMs provoca *fatiga de revisión*, mientras que otorgar autonomía total a la IA genera desviaciones arquitectónicas y lógica de negocio alucinada.
- **La Solución SDD-GL**: El criterio humano se enfoca exclusivamente en el **Gate** (aprobando el contrato de especificación). Tras la aprobación, el **Glass Box Loop** se ejecuta autónomamente. Si surge un escenario no previsto, el bucle se detiene inmediatamente y escala al desarrollador mediante el Registro de Ambigüedades (*Ambiguity Log*) en lugar de asumir decisiones no especificadas.
- **Flexibilidad con Gate Adaptativo**: Posibilidad de elegir entre ⚡ **`GATE-EXPRESS`** (generación en 1 paso para hotfixes y tareas atómicas) y 🛡️ **`GATE-STRICT`** (puntos de control sección por sección para modelos de dominio complejos).

### 2. 🛡️ Verificación Multicapa AC/DC: 4 Barreras de Calidad Obligatorias
Los asistentes de IA tradicionales solo comprueban si el código compila o pasan pruebas elementales. SDD-GL exige cuatro capas de verificación en todo el Completion Map:
1. **Capa Funcional**: Valida todos los Criterios de Aceptación (GIVEN/WHEN/THEN), Reglas de Negocio (invariantes) y Flujos Alternativos mediante pruebas TDD.
2. **Capa Estática**: Garantiza cero errores de sintaxis, 100% de tipado estricto y conformidad absoluta con linters.
3. **Capa de Seguridad**: Ejecuta análisis SAST, audita dependencias, previene fugas de credenciales y analiza vulnerabilidades CWE comunes.
4. **Capa de Arquitectura**: Hace cumplir las fronteras modulares, el desacoplamiento de capas y las leyes de diseño declaradas en `CONSTITUTION.md`.

### 3. ⚡ Auto-Reparación Determinista (`solve-agent`)
- Cuando surgen errores menores de linter, sintaxis, imports o aserciones durante la verificación, reinvocar al agente programador completo consume tokens y tiempo de forma innecesaria.
- El agente especializado **`solve-agent`** aplica correcciones quirúrgicas en $\le 3$ intentos acotados sin alterar la lógica de negocio ni la arquitectura, acelerando los tiempos de entrega.

### 4. 🔌 Estándar Universal Model Context Protocol (MCP)
- SDD-GL opera como un servidor nativo de **Model Context Protocol** (`sdd-gl`).
- Ejecuta el mismo estándar de gobernanza en **Cursor**, **Windsurf**, **Claude Code y Desktop**, **Google Antigravity CLI & IDE**, **VS Code** (Cline/Roo) y **Zed** sin ataduras a un único proveedor.
- Expone 8 herramientas estandarizadas: `sdd_create_contract`, `sdd_validate_gate`, `sdd_step_loop`, `sdd_log_ambiguity`, `sdd_get_status`, `sdd_get_metrics`, `sdd_audit_traceability` y `sdd_generate_dashboard`.

### 5. 📈 Métricas Cuantificadas y Auditoría de Trazabilidad Continua
- **Tasa de Calidad en Primer Pase (FPQR)**: De los ítems reclamados y después verificados, qué parte pasó al primer intento, con `/sdd-metrics`.
- **Auditoría de Trazabilidad**: Escaneo continuo con `/sdd-audit` para detectar especificaciones huérfanas o lógica de dominio no asociada a un contrato.
- **Trazas de Auditoría Glass Box**: Cada micro-paso de ejecución se guarda de forma transparente en `.sdd/runs/` con diffs, logs y fundamentaciones técnicas.

---

## Dashboard Visual Vivo y Métricas Locales de Uso

SDD-GL incluye un **Dashboard Visual Vivo** interactivo y publicable. Cada usuario genera su propia copia desde su máquina:

![Dashboard con métricas reales](docs/assets/dashboard-sample.png)

*Captura real de un proyecto de ejemplo conducido por el Loop: 97.1% FPQR, 72 invocaciones del MCP en 2 sesiones de cliente, 2 contratos resueltos.*

### Capacidades Destacadas del Dashboard
* 📊 **Tasa de Calidad en Primer Pase (FPQR)** e indicadores por capa, calculados desde `.sdd/metrics.json`; muestran "sin datos" hasta que exista telemetría real.
* 🛡️ **Matriz de Verificación en 4 Capas** (Funcional, Análisis Estático, Seguridad SAST, Guardián Arquitectónico).
* 🌐 **Telemetría local de uso del MCP**: invocaciones reales por herramienta, sesiones y clientes declarados (`clientInfo`) desde `.sdd/usage.json`.
* 📋 **Rendimiento de Features vs. Correcciones** y distribución de modos de gobernanza, calculados desde los contratos en disco.
* 🔒 **Privacidad por Diseño y Cero PII**: el ledger de uso guarda solo contadores, nombres de tool, cliente/versión declarados y fechas — nunca argumentos, prompts, rutas, usuarios ni tokens.
* 🌍 **Publicable, no global**: el HTML generado lleva los datos embebidos y no hace llamadas de red, así que podés publicarlo como *tu propia* métrica de uso de la metodología. No existe agregación central.

> [!NOTE]
> No hay telemetría global del ecosistema. Un servidor MCP stdio local no puede ver otras máquinas, así que cualquier cifra "global" sería inventada. Medir adopción entre usuarios requeriría un endpoint remoto opt-in, fuera de alcance por ahora.

### Cómo generarlo

```bash
npm run dashboard         # dashboard local -> .sdd/dashboard.html (privado; publicalo vos si querés)
npm run dashboard:public  # showcase público -> docs/index.html (lee solo examples/contracts/)
```

El dashboard local nunca se escribe en `docs/`, así los contratos de trabajo y la telemetría no pueden filtrarse a la página publicada por accidente.

### Reproducir la captura de ejemplo

La imagen de arriba sale de un proyecto fixture descartable que ejercita los casos borde (contratos DRAFT/APPROVED/RESOLVED, waivers, contradicciones, presupuesto excedido, dependencias, ítems interrumpidos y telemetría MCP + CLI). Nunca se versiona:

```bash
node test-sandbox/fixtures/demo-project.js              # lo crea en un directorio temporal
node test-sandbox/fixtures/demo-project.js ./mi-demo    # o en una carpeta nueva o vacía que elijas
```

El script imprime la ruta del proyecto; abrí `.sdd/dashboard.html` dentro de él.



---

## Inicio Rápido e Instalación

Sigue esta guía paso a paso para configurar y comenzar a utilizar SDD-GL en tu entorno de desarrollo preferido.

### 1. Requisitos Previos
- **Node.js** (versión `>= 18.0.0`) para la ejecución del Servidor MCP.
- Cualquier cliente de IA compatible: **Cursor**, **Windsurf**, **Claude Desktop / Claude Code**, **OpenCode**, **Warp**, **Google Antigravity CLI & IDE**, **VS Code** (con Cline/Roo Code) o **Zed**.
- Un proyecto de desarrollo controlado bajo un repositorio de **Git**.

---

### 2. Elige tu Método de Instalación

#### 📦 Método 0: paquete npm (recomendado)
Publicado como **`sdd-gl`** en npm — sin clonar ni spec de GitHub:

```bash
npm install -g sdd-gl               # dos comandos: sdd (CLI) y sdd-gl-mcp (servidor)
cd mi-proyecto
sdd init --with-agents          # .sdd/, contracts/ y los orquestadores + adaptadores
sdd status
```

Para la configuración de un cliente MCP, apuntá al binario del servidor:

```json
{
  "mcpServers": {
    "sdd-gl": {
      "command": "npx",
      "args": ["-y", "--package", "sdd-gl", "sdd-gl-mcp"]
    }
  }
}
```

> Un paquete con dos binarios no se resuelve solo por el nombre del paquete, así que `npx` siempre nombra el binario: `--package sdd-gl sdd-gl-mcp`.

#### 🌐 Método 1: Servidor MCP Universal desde GitHub (Cursor, Windsurf, OpenCode, Warp, Claude Desktop, VS Code)
Sin necesidad de clonar repositorios manualmente. Añade el servidor MCP directamente desde GitHub a la configuración de tu IDE o cliente de terminal (`~/.cursor/mcp.json`, `claude_desktop_config.json`, configuración de OpenCode o Cline MCP):

```json
{
  "mcpServers": {
    "sdd-gl": {
      "command": "npx",
      "args": ["-y", "--package", "github:CharlyZeta/SDD-GL", "sdd-gl-mcp"]
    }
  }
}
```
*O configúralo de forma local si clonaste el repositorio:*
```json
{
  "mcpServers": {
    "sdd-gl": {
      "command": "node",
      "args": ["./mcp/server.js"]
    }
  }
}
```
*Equipa instantáneamente a tu entorno con 8 herramientas nativas: `sdd_create_contract`, `sdd_validate_gate`, `sdd_step_loop`, `sdd_log_ambiguity`, `sdd_get_status`, `sdd_get_metrics`, `sdd_audit_traceability` y `sdd_generate_dashboard`.*

#### ⚡ Método 2: Plugin para Claude Code
En tu terminal, instala SDD-GL como plugin nativo de Claude Code directamente desde GitHub:
```bash
claude plugin add github:CharlyZeta/SDD-GL
```
O clonándolo dentro de tu directorio local de plugins de Claude:
```bash
git clone https://github.com/CharlyZeta/SDD-GL.git ~/.claude/plugins/sdd-gl
```

#### 🤖 Método 3: Google Antigravity CLI e IDE
Para instalar las habilidades nativas, protocolos y orquestadores en tu proyecto:
```bash
git clone https://github.com/CharlyZeta/SDD-GL.git .sdd-tmp
cp -r .sdd-tmp/.agents/skills .agents/skills
cp -r .sdd-tmp/protocol protocol
cp -r .sdd-tmp/presets presets
cp .sdd-tmp/AGENTS.md .
cp .sdd-tmp/CONSTITUTION.md .
mkdir -p contracts
rm -rf .sdd-tmp
```

#### 📦 Método 4: Submódulo de Git
Vincula SDD-GL a tu repositorio para recibir actualizaciones upstream fácilmente:
```bash
git submodule add https://github.com/CharlyZeta/SDD-GL.git .sdd-gl
cp .sdd-gl/CLAUDE.md .
cp .sdd-gl/AGENTS.md .
cp -r .sdd-gl/protocol .
cp -r .sdd-gl/presets .
mkdir -p contracts
```

---

### 3. Configuración del Stack y Presets Recomendados
Elige un preset listo para producción desde `presets/` o crea un archivo `stack.md` en el directorio raíz:
```markdown
# Stack de Desarrollo
- Lenguaje: Java 21 / Python 3.12 / TypeScript 5
- Framework: Spring Boot 3.3 / FastAPI / Node.js
- Pruebas: JUnit 5 / Pytest / Vitest
- Estilo Arquitectónico: Arquitectura Hexagonal + DDD
```
> [!NOTE]
> Los presets en `presets/` proporcionan configuraciones Zero-Config para Java Spring Boot, Python FastAPI y TypeScript Node.js.

---

## Guía de Uso

### Línea de comandos (sin cliente MCP)

El mismo core está disponible como CLI, así SDD-GL funciona en una terminal o en CI:

| Comando | Qué hace |
| :--- | :--- |
| `sdd init [--with-agents [--update]]` | prepara el proyecto (`.sdd/config.json`, `contracts/`, `CONSTITUTION.md`); `--with-agents` además copia los orquestadores, el protocolo y los adaptadores; `--update` actualiza las plantillas que no editaste y lista las que sí; `--private` deja los contratos fuera de git |
| `sdd doctor` | diagnóstico de la instalación con OK / WARN / FAIL y cómo corregir cada hallazgo |
| `sdd status` | todos los contratos con estado, modo y progreso del Completion Map |
| `sdd new "historia"` | crea un contrato (`--type FEAT\|FIX`, `--area UI` para `FIX-UI-001`, `--gate EXPRESS\|STRICT`, o `--mini` para un cambio chico: una intención y de 1 a 4 criterios, con la misma aprobación y los mismos controles) |
| `sdd validate <ID>` | checklist de Gate + contradicciones BR↔AC + atomicidad (`STORY_*`, `BUDGET_EXCEEDED`) |
| `sdd next` | qué hacer ahora, respetando `depends_on` |
| `sdd loop <ID>` | reclama el próximo ítem y entrega al agente solo el contexto de ese ítem (criterio, reglas, entidades y supuestos), no el contrato completo (`--pass`/`--fail`/`--blocked` para reportar); `--pass` exige `--evidence` con la salida real, y `--blocked` sin `--item` bloquea el ítem en curso |
| `sdd graph` | orden de ejecución según `depends_on`, ciclos y dependencias inexistentes |
| `sdd approve <ID>` | ficha de una pantalla para decidir: objetivo, criterios, reglas y supuestos abiertos; no modifica nada |
| `sdd approve <ID> --yes` | HO-Gate desde la terminal: registra aprobador, fecha y hash del spec; si la spec cambia después, el Loop se niega a correr y devuelve el contrato al Gate. `--confirm-assumptions` confirma además los supuestos abiertos |
| `sdd split <ID>` | propone el corte de un contrato sobredimensionado (`--write` crea los borradores) |
| `sdd reconcile <ID>` | reabre solo los ítems cuyo criterio cambió en el spec |
| `sdd review` | heatmap de cobertura por contrato: qué BR/AC tienen test y cuáles quedan huérfanos (mismo corpus y regla que `sdd_audit_traceability` por MCP; lee `test_dirs` y `source_dirs` de `.sdd/config.json`) |
| `sdd verify <ID>` | corre una vez el comando de cada capa y cierra los ítems que prueba; un AF, BR o AC necesita la suite en verde y un título de test que nombre el contrato y el criterio |
| `sdd watch [ID]` | panel de avance en la terminal: ítems verificados, declarados y abiertos, intento en curso y si te necesita (`--once` lo imprime una vez) |
| `sdd dashboard` | genera el dashboard local y privado en `.sdd/dashboard.html` |
| `sdd sync` | verifica que cada agente exista en todos los adaptadores de plataforma |
| `sdd report <ID>` | informe de ejecución: mapa, eventos de corrida, métricas y veredicto |

### Verificado o declarado

`sdd verify` toma cada comando de `SDD_LOOP_CMD_<CAPA>`, luego de `.sdd/config.json` y, en la capa funcional, usa `npm test` si el proyecto lo define:

```json
{ "commands": { "functional": "mvn -q test", "static": "npm run lint" } }
```

Cada ✅ dice de dónde viene. **Verificado**: SDD-GL corrió el comando y guardó su código de salida y el commit. **Declarado**: alguien lo reportó con `sdd loop --pass`. La tasa de primera pasada cuenta los ítems reclamados con `sdd loop` y después verificados, cada uno una sola vez y con su primer resultado; uno que falló antes no cuenta como primera pasada, y sin ítems reclamados dice "sin datos". `sdd verify` prueba que la suite pasó y que un test nombra el criterio, no que el test sea bueno.

El comando lo define el entorno (`SDD_LOOP_CMD_<CAPA>`), después el `.sdd/config.json` del proyecto y después `npm test`; ningún argumento de las herramientas MCP puede fijarlo. Corre en una shell con los permisos de tu usuario, así que revisalo antes de ejecutar `sdd verify` en un repositorio ajeno.

Todos aceptan `--json` (para CI) y `--root <dir>`. Los códigos de salida son estables: `0` sin hallazgos, `1` con hallazgos, `2` error de uso. Los comandos de lectura nunca crean archivos en el proyecto.

### Iniciar una nueva Funcionalidad (Feature)
Para iniciar el diseño e implementación de una nueva funcionalidad, ejecuta:
```bash
/sdd-feature "registrar un pago entre dos cuentas"
```
El proceso generará un contrato en borrador (`DRAFT`) e iniciará la fase **Gate**:
```
✅ Contract creado: contracts/FEAT-0001.md

📋 Revisá y completá antes de aprobar:
   - [ ] Business Rules (BR-XXX como invariante verificable)
   - [ ] Acceptance Criteria (AC-XXX en formato GIVEN/WHEN/THEN)
   - [ ] Alternative Flows si aplica

   ⏸️  Cuando estés listo: sdd approve FEAT-0001 --yes
```
El agente `requirements-agent` te ayudará a estructurar las secciones necesarias, y el `reviewer-agent` comprobará la coherencia del diseño antes de dar paso a la aprobación.

### Iniciar una Corrección (Bugfix)
Para resolver un fallo en el sistema con un Gate simplificado que no requiere el modelado completo de casos de uso:
```bash
/sdd-fix "el saldo no se actualiza cuando el pago falla a mitad"
```
Solo necesitarás definir los siguientes datos básicos en la especificación del bugfix:
```markdown
## User Story
- Como: titular de la cuenta
- Quiero: conservar mi saldo cuando un pago falla
- Para: no perder dinero en una transacción fallida

## Pasos de Reproducción
1. Iniciar pago por 500 ARS.
2. Simular un fallo en el paso de acreditación.
3. Verificar el saldo de la cuenta origen.

## Comportamiento Actual
El saldo de origen se debita a pesar de que la transacción falló.

## Comportamiento Esperado
El saldo no debe verse alterado si el pago no se completa con éxito.

## Criterios de Aceptación
- AC-001: GIVEN pago iniciado WHEN falla la acreditación
          THEN el saldo origen no cambia y el pago queda en FAILED.
```

### Consultar el Estado del Proyecto
Para visualizar un resumen del estado de todas las especificaciones y el progreso del Loop, ejecuta:
```bash
/sdd-status
```
El sistema devolverá una vista detallada:
```
📊 SDD-GL Status

🔴 DRAFT (Gate — esperando revisión)
   └── FEAT-0003: Alta de usuario con verificación de email

🟡 APPROVED (Loop en progreso)
   └── FEAT-0002: Transferencia internacional [8/11 ✅]

🟢 RESOLVED
   └── FEAT-0001: Registrar pago entre cuentas [12/12 ✅]
   └── FIX-0001: Fix rollback de saldo en pago fallido [4/4 ✅]

```

### Consultar Métricas de Calidad
Para inspeccionar el First-Pass Quality Rate (FPQR), el promedio de reintentos y las tasas de éxito por capa, ejecuta:
```bash
/sdd-metrics
```
Salida:
```
📊 Resumen de Métricas de Calidad SDD-GL
=============================================
Total de Contratos Evaluados: 4 (FEAT: 3, FIX: 1)

• First-Pass Quality Rate (FEAT): 80.0%
• First-Pass Quality Rate (FIX):  100.0%
• First-Pass Rate Global:         85.0%

• Promedio de Reintentos:         0.35
• Tasa de Escalado a Gate:        15.0%

Tasa de Éxito por Capa de Verificación (1er intento):
  - 🧪 Pruebas Funcionales:  92.5%
  - 🔍 Análisis Estático:    95.0%
  - 🛡️ Escaneo de Seguridad: 100.0%
  - 🏛️ Guardrail Arq.:       100.0%
=============================================
```

### Auditar Trazabilidad de Requisitos
Para auditar la cobertura de especificaciones y detectar requisitos huérfanos o código de dominio no especificado, ejecuta:
```bash
/sdd-audit
```
Salida:
```
🔍 Reporte de Auditoría de Trazabilidad SDD-GL
=============================================
Total de Contratos Inspeccionados: 4
Puntaje de Cobertura de Especificación: 95.0%
Estado: ✅ Todas las especificaciones validadas en el código activo.
=============================================
```

### Generar el Dashboard Visual Vivo
Para generar o actualizar el dashboard visual interactivo en HTML con métricas y telemetría en tiempo real:
```bash
sdd dashboard

# O invoca la herramienta MCP desde tu IDE
# Herramienta: sdd_generate_dashboard
```
Salida:
```
✅ Dashboard generado en .sdd/dashboard.html
```

---

## Ejemplo de Contrato Completo

A continuación se presenta una especificación real (`Contract`) tras superar la fase de validación de **Gate** y justo antes de pasar al **Loop** autónomo de desarrollo:

```markdown
# CONTRACT: Registrar un pago entre dos cuentas
# ID: FEAT-0001
# Status: APPROVED
# Mode: LOOP

## Intent
Permitir que un usuario registre un pago desde una cuenta origen
hacia una cuenta destino, debitando y acreditando los saldos correspondientes.

## Use Case
**Actor:** Usuario autenticado
**Goal:** Registrar un pago entre dos cuentas

### Main Flow
1. El usuario selecciona cuenta origen y cuenta destino
2. El usuario ingresa el monto del pago
3. El sistema registra el pago y actualiza los saldos

### Alternative Flows
- AF-01: Saldo insuficiente → error INSUFFICIENT_FUNDS sin modificar saldos
- AF-02: Cuenta origen = cuenta destino → error SAME_ACCOUNT_NOT_ALLOWED
- AF-03: Cuenta no pertenece al usuario → error ACCOUNT_NOT_FOUND

## Business Rules
- BR-001: El monto del pago debe ser mayor a cero
- BR-002: La cuenta origen debe tener saldo suficiente para cubrir el monto
- BR-003: La cuenta origen y destino no pueden ser la misma
- BR-004: La cuenta origen debe pertenecer al usuario autenticado
- BR-005: El estado inicial de todo pago registrado es PENDING

## Acceptance Criteria
- AC-001: GIVEN cuenta origen con saldo 1000 y cuenta destino distinta
          WHEN el usuario registra un pago de 200
          THEN saldo origen queda en 800, saldo destino suma 200,
               pago en estado COMPLETED
- AC-002: GIVEN cuenta origen con saldo 100
          WHEN el usuario intenta registrar un pago de 500
          THEN el sistema rechaza con INSUFFICIENT_FUNDS y ningún saldo cambia
- AC-003: GIVEN el usuario selecciona la misma cuenta como origen y destino
          WHEN intenta registrar el pago
          THEN el sistema rechaza con SAME_ACCOUNT_NOT_ALLOWED

## Entities Affected
- Payment: monto, cuentaOrigen, cuentaDestino, fecha, estado
- Account: saldo

## Ambiguity Log
- [x] BR-004: RESUELTO — cuenta destino puede pertenecer a cualquier usuario

## Completion Map
# generated: 2026-08-03 10:30
# Main Flow | integration-test:FEAT-0001-main  | coder+tester | ❌
# AF-01     | unit-test:FEAT-0001-af01          | tester       | ❌
# AF-02     | unit-test:FEAT-0001-af02          | tester       | ❌
# AF-03     | unit-test:FEAT-0001-af03          | tester       | ❌
# BR-001    | unit-test:FEAT-0001-br001         | tester       | ❌
# BR-002    | unit-test:FEAT-0001-br002         | tester       | ❌
# BR-003    | unit-test:FEAT-0001-br003         | tester       | ❌
# BR-004    | unit-test:FEAT-0001-br004         | tester       | ❌
# BR-005    | unit-test:FEAT-0001-br005         | tester       | ❌
# AC-001    | assertion:FEAT-0001-ac001         | tester       | ❌
# AC-002    | assertion:FEAT-0001-ac002         | tester       | ❌
# AC-003    | assertion:FEAT-0001-ac003         | tester       | ❌
```

---

## Caso de Estudio: Validación End-to-End del Framework

Para verificar la robustez y consistencia de la máquina de estados, los agentes y los bucles de reintentos de SDD-GL, validamos el ciclo de vida completo del framework utilizando un contrato complejo de **Cuenta de Fideicomiso (Escrow Agreement)** en un entorno de pruebas (validado bajo la ejecución de QA ID `62b817c9-f8bd-425d-af0a-84c642151b66`).

### Fases del Ciclo de Validación

#### 1. Modo Gate y Detección de Contradicciones
* **Configuración**: Creamos un contrato en borrador (`FEAT-9999.md` en `Status: DRAFT` / `Mode: GATE`).
* **Inyección de Conflicto**: Especificamos la regla `BR-001` (el monto del fideicomiso debe ser positivo) pero redactamos un criterio incompatible `AC-002` (la inicialización del fideicomiso tiene éxito con un monto de 0).
* **Validación**: El `reviewer-agent` ejecutó el análisis de consistencia, detectó y bloqueó la contradicción con éxito, y la registró en el log de ambigüedades:
  ```markdown
  - [ ] BR-001 vs AC-002: Escrow amount must be positive, but AC-002 specifies that amount 0 succeeds.
  ```
* **Resolución**: Corregimos `AC-002` para esperar un fallo de inicialización. Tras esto, la validación pasó con éxito y se generó el resumen pre-aprobado.

#### 2. Modo Loop y Reintento Guiado del Programador
* **Activación**: Aprobamos el contrato con `sdd approve`, que lo deja en `Status: APPROVED` y `Mode: LOOP`. El sistema autogeneró un Completion Map con 8 criterios de prueba.
* **Inyección de Defecto**: Introdujimos un error de programación en el cálculo de comisiones (comisión fija de `1.5` en lugar del `1.5%` del depósito).
* **Bucle TDD**: Ejecutar las pruebas falló en `AC-001`. Tras 3 intentos fallidos de implementación, el Loop invocó al `reviewer-agent`, el cual analizó el error y sugirió la fórmula correcta al programador:
  ```javascript
  this.feeCollected = 0.015 * this.deposited;
  this.releasedAmount = this.deposited - this.feeCollected;
  ```
* **Aplicación**: El `coder-agent` aplicó la sugerencia de corrección del revisor y las 8 pruebas pasaron exitosamente.

#### 3. Bloqueo en Loop y Escalado a Gate
* **Inyección de Ambigüedad**: Añadimos una regla de penalización por disputa (`BR-004`) sin definir el mecanismo de resolución de disputas ni quién pagaría dicha comisión.
* **Escalado**: El `tester-agent` marcó la regla como `NOT_WRITABLE` (no escribible) debido a la falta de especificación. El Loop detuvo la ejecución inmediatamente, registró el bloqueo en el `Ambiguity Log` y regresó el contrato a `DRAFT` / `GATE`:
  ```markdown
  - [ ] BR-004: The dispute penalty fee logic is ambiguous. The contract does not define how a dispute is resolved...
  ```
* **Resolución**: Completamos los detalles de resolución de disputas en el contrato, re-aprobamos a modo `LOOP`, el coder implementó el código correspondiente y se reanudó la ejecución.

#### 4. Final Estructurado de Pruebas
Las 9 pruebas (unitarias, de integración y aserciones) pasaron con éxito, transicionando el contrato a `Status: RESOLVED`:
```bash
✔ Main Flow: Escrow lifecycle integration (1.34ms)
✔ AF-01: Dispute period expires without action -> auto-release (0.19ms)
✔ AF-02: Refund requested before dispute period expires -> block (0.55ms)
✔ BR-001: Escrow amount must be positive (0.24ms)
✔ BR-002: System fee of 1.5% is deducted upon release (0.24ms)
✔ BR-003: Dispute period must be between 1 and 30 days (1.49ms)
✔ BR-004: Dispute penalty fee of 3% is deducted upon dispute resolution favoring Seller (0.33ms)
✔ AC-001: GIVEN dispute period 10 days WHEN release called THEN fee is 1.5% and remaining transferred (0.23ms)
✔ AC-002: GIVEN escrow with amount 0 WHEN initialized THEN it fails (0.27ms)
ℹ tests 9 | pass 9 | fail 0
```

---

## Los Seis Agentes Especializados

SDD-GL incluye seis agentes especializados que colaboran entre sí. No requieren configuración manual; el orquestador se encarga de invocarlos con el contexto adecuado en cada etapa del ciclo.

### `requirements-agent`
Opera exclusivamente durante la fase de **Gate**. Completa las secciones del contrato (de forma iterativa en modo `STRICT` o en un solo paso en modo `EXPRESS`) para garantizar que no se omitan detalles. Formatea las reglas de negocio como invariantes lógicas y estructura los criterios de aceptación bajo el estándar GIVEN/WHEN/THEN.

### `reviewer-agent`
Opera de manera transversal tanto en **Gate** como en **Loop**.
* En **Gate**, valida la consistencia lógica interna antes de la aprobación humana: detecta contradicciones entre reglas de negocio y criterios de aceptación, referencias a datos inexistentes y criterios no comprobables.
* En **Loop**, analiza los fallos tras tres intentos para discernir si se trata de un error de implementación (lo que provoca un reintento guiado) o de una ambigüedad conceptual en el contrato (lo que detiene el flujo y escala a Gate).

### `coder-agent`
Opera únicamente durante la fase de **Loop**. Es el encargado de escribir el código de la aplicación y de subsanar los fallos estructurales reportados por las pruebas. Respeta fielmente las tecnologías y convenciones del proyecto (`CONSTITUTION.md`, `stack.md` o presets). Si requiere tomar una decisión de diseño no documentada, escala a Gate.

### `tester-agent`
Opera durante la fase de **Loop**. Diseña y ejecuta la suite de pruebas funcionales para verificar cada regla de negocio (BR), flujo alternativo (AF) y criterio de aceptación (AC).

### `verifier-agent`
Opera durante la fase de **Loop**. Ejecuta las capas no funcionales de verificación:
* **Análisis Estático y Tipos**: Valida sintaxis, tipado estricto y linters.
* **Escaneo de Seguridad**: Analiza vulnerabilidades, dependencias inseguras y fuga de secretos.
* **Guardrail Arquitectónico**: Garantiza el respeto a los límites de módulos y principios de `CONSTITUTION.md`.

### `solve-agent`
Opera como un agente de autorreparación rápida en el **Loop**. Cuando `verifier-agent` o `tester-agent` detectan fallos acotados (lint, imports, tipado simple o ajustes menores en assertions), `solve-agent` aplica fixes localizados en $\le 3$ intentos, evitando costosas re-invocaciones al Coder. Tiene estrictamente prohibido alterar arquitectura o reglas de negocio.

---

## Casos de Uso Críticos y Robustez

El protocolo de SDD-GL está optimizado para lidiar con escenarios complejos del día a día, minimizando la pérdida de tiempo y el retrabajo.

### 1. Detección de Contradicciones en la Fase Gate
Supongamos el siguiente conflicto lógico en la especificación:
```markdown
BR-001: El monto debe ser mayor a cero.
AC-002: GIVEN monto=0 WHEN transfiere THEN el sistema acepta la transacción.
```
* **Comportamiento**: El `reviewer-agent` identifica la inconsistencia de inmediato durante la fase de Gate. El sistema bloquea el cambio de estado a `APPROVED` y presenta al desarrollador las alternativas para corregirlo.
* **Importancia**: Evita la escritura de pruebas destinadas a fallar por incompatibilidad de requisitos, impidiendo que el Loop inicie con un diseño defectuoso.

### 2. Recuperación ante Fallos (Crash Recovery) sin Pérdida de Progreso
Si la ejecución se interrumpe durante la fase de Loop (por ejemplo, debido a fallos de red, límites de llamadas a la API o interrupción de la consola), el estado actual se conserva intacto en el disco mediante el Completion Map:
```markdown
# Main Flow | integration-test:FEAT-0001-main | coder+tester | ✅
# AF-01     | unit-test:FEAT-0001-af01         | tester       | ✅
# AF-02     | unit-test:FEAT-0001-af02         | tester       | ⏳  ← Interrumpido aquí
# BR-001    | unit-test:FEAT-0001-br001        | tester       | ❌
```
* **Comportamiento**: Al reanudar el comando, el Loop lee el archivo del mapa y retoma las tareas en el punto exacto donde se detuvo (`AF-02`). Las tareas completadas (`✅`) no se vuelven a ejecutar.
* **Importancia**: Garantiza la viabilidad del flujo autónomo en proyectos de gran envergadura o con extensas suites de pruebas.

### 3. Resolución Incremental de Ambigüedades
El Loop detiene su ejecución y escala al desarrollador al primer bloqueo irresoluble o falta de definición de diseño que encuentre, en lugar de acumular suposiciones. Cada interacción Gate/Loop mantiene la coherencia histórica del Completion Map:
```
Ciclo 1: Flujo Principal ✅, AFs ✅, BR-001..BR-002 ✅, BR-003 ❌ (Ambigüedad) → Escala a Gate
Ciclo 2: BR-003 ✅, BR-004 ✅, AC-001 ❌ (Ambigüedad) → Escala a Gate
Ciclo 3: AC-001 ✅, AC-002 ✅, AC-003 ✅ → Estado final: RESOLVED
```
* **Importancia**: Resolver las dudas de manera secuencial evita que el código se desvíe de los requisitos del negocio y previene refactorizaciones masivas al final del proceso.

---

## Comparativa con Otras Metodologías

| Criterio / Característica | SDD-GL | AIUP (Martinelli) | Kiro | BMad |
| :--- | :--- | :--- | :--- | :--- |
| **Diseñado para** | 1 Desarrollador (Solo) | Equipos | Equipos | Equipos |
| **Control Humano** | Selectivo (solo en especificación) | En cada fase del ciclo | En cada fase del ciclo | En cada fase del ciclo |
| **Criterios de Aceptación (Done)** | Inferidos automáticamente | Definidos manualmente | Definidos manualmente | Definidos manualmente |
| **Recuperación ante Caídas** | ✅ Sí (Persistencia por ítem) | ❌ No | ❌ No | ❌ No |
| **Contradicciones en Validación** | ✅ Detectada antes de aprobar | ❌ No | Parcial | ❌ No |
| **Múltiples Ambigüedades** | ✅ Ciclos independientes | ❌ No | ❌ No | ❌ No |
| **Compatibilidad Tecnológica** | ✅ Stack-agnostic | Parcial (plugins específicos) | ❌ No | ❌ No |
| **Proyectos Existentes (Brownfield)**| ✅ Soportado (vía `/sdd-fix`) | Limitado | ❌ No | ❌ No |

---

## Recomendaciones de Uso

### Cuándo utilizar `/sdd-feature`
- Desarrollo de nuevas funcionalidades con un dominio de datos no trivial (que involucren más de dos entidades).
- Modificaciones que impacten o redefinan las reglas de negocio preexistentes.
- Escenarios donde se requiera una trazabilidad rigurosa y documentada entre especificaciones y pruebas.

### Cuándo utilizar `/sdd-fix`
- Corrección de fallos (bugs) donde el comportamiento erróneo actual y el esperado estén plenamente identificados.
- Regresiones de software (funcionalidad que previamente operaba de manera correcta).
- Parches críticos o urgentes que se beneficien de un proceso Gate simplificado.

### Cuándo evitar el uso de SDD-GL
- Pruebas de concepto (spikes técnicos) o exploraciones libres de código sin criterios de aceptación iniciales.
- Tareas exclusivas de infraestructura, scripts de despliegue o cambios de configuración que no contengan lógica de negocio.
- Refactorizaciones puras que no alteren el comportamiento externo (puesto que no hay cambios en la especificación).
- Proyectos que no posean una base o suite de pruebas automatizadas (dado que el Loop requiere ejecutar tests para validar la completitud).

### Recomendaciones para Redactar Especificaciones de Calidad
* **Reglas de Negocio (Business Rules)**: Defínelas como invariantes lógicas verificables en lugar de descripciones de comportamiento.
  * ❌ `BR-001: El sistema debe validar el monto antes de procesar.`
  * ✅ `BR-001: El monto de la transacción debe ser mayor a cero.`
* **Criterios de Aceptación (Acceptance Criteria)**: Asegúrate de que las condiciones `GIVEN` reflejen estados reproducibles de datos y no descripciones genéricas.
  * ❌ `AC-001: GIVEN que el usuario tiene saldo suficiente WHEN realiza la transferencia THEN se procesa correctamente.`
  * ✅ `AC-001: GIVEN una cuenta origen con saldo 1000 WHEN transfiere 200 THEN el saldo final de la cuenta origen queda en 800.`
* **Flujos Alternativos (Alternative Flows)**: Especifica claramente el resultado final esperado o el código de error correspondiente, no solo la condición detonante.
  * ❌ `AF-01: Saldo insuficiente.`
  * ✅ `AF-01: Saldo insuficiente → retorna el error INSUFFICIENT_FUNDS sin modificar saldos.`

---

## Alcance y Limitaciones

### Lo que SDD-GL proporciona
- Un marco estructurado de trabajo y protocolo operativo (no incluye ni impone librerías en tu código).
- Orquestación automatizada de agentes para la redacción de especificaciones, desarrollo y generación de pruebas.
- Trazabilidad nativa entre las especificaciones del contrato y los casos de prueba generados.
- Validación temprana de inconsistencias conceptuales antes de la generación de código fuente.
- Persistencia de estados de ejecución para tolerar interrupciones del entorno.

### Lo que SDD-GL no cubre
- No determina ni restringe los lenguajes, frameworks o herramientas de pruebas de tu stack tecnológico.
- No gestiona ni crea recursos de infraestructura (como contenedores de Docker, flujos de CI/CD o migraciones de base de datos).
- No pretende reemplazar herramientas de gestión de proyectos o tableros de incidencias (como Jira, GitHub Issues o Linear).
- No garantiza la idoneidad ni calidad de las pruebas si el contrato de origen posee fallos lógicos o está mal redactado.
- Requiere de un runtime compatible (como Claude Code o Antigravity CLI) para ejecutar los flujos del agente.

### Limitaciones Conocidas
* **Los borradores del split necesitan una persona**: `sdd split --write` crea los stubs con los criterios asignados, pero la User Story y el Main Flow de cada parte se escriben a mano antes de aprobar.
* **La evidencia declarada se controla por presencia, no por veracidad**: `sdd loop --pass` rechaza una evidencia vacía, pero no puede saber si es real. `sdd verify` corre el comando por su cuenta, y todas las vistas separan ambas.
* **Los reintentos son protocolo, no código**: el límite de 3 intentos y el reintento guiado del reviewer están definidos en `protocol/loop.md`; el núcleo no cuenta intentos.
* **La reconciliación es textual**: el hash cubre el texto normalizado del criterio, así que reformular una regla sin cambiar su significado también reabre el ítem.

---

## Estructura del Repositorio

```
sdd-gl/
├── README.md                ← Documentación principal (inglés).
├── README.es.md             ← Documentación completa en español.
├── CHANGELOG.md             ← Historial de versiones, la más nueva arriba.
├── plugin.json              ← Manifiesto del plugin y multiplataforma.
├── package.json             ← Manifiesto del paquete, scripts y el binario `sdd`.
├── package-lock.json        ← Árbol de dependencias bloqueado (CI usa `npm ci`).
├── CLAUDE.md                ← Orquestador para Claude Code.
├── AGENTS.md                ← Orquestador para Antigravity CLI e IDE.
├── CONSTITUTION.md          ← Leyes arquitectónicas y guardrails de seguridad.
├── LICENSE                  ← MIT.
├── bin/
│   ├── watch.js             ← Panel de avance en la terminal (solo lectura).
│   └── sdd.js               ← CLI: init, status, new, validate, next, report, approve, loop, verify, watch, graph, split, reconcile, review, dashboard, sync, doctor.
├── docs/
│   ├── index.html           ← Dashboard público del showcase (solo examples/, nunca los contratos privados).
│   ├── INSTALACION.md       ← Instalación paso a paso por plataforma.
│   ├── DEPLOY.md            ← Checklist de publicación para mantenedores.
│   └── assets/
│       └── dashboard-sample.png ← Captura real de un proyecto de ejemplo.
├── protocol/
│   ├── contract.md          ← Formato del contrato, reglas de inferencia y presupuesto de atomicidad.
│   ├── gate.md              ← Protocolo Gate (EXPRESS vs STRICT) y checklists.
│   ├── loop.md              ← Protocolo Loop, reintentos, auditoría Glass Box y ruta de ambigüedad.
│   └── interop.md           ← Interop con skills de comportamiento (precedencia, enrutado, cierre).
├── presets/                 ← Presets de stack sin configuración.
│   ├── java-spring-boot.md
│   ├── python-fastapi.md
│   └── typescript-node.md
├── mcp/                     ← Servidor MCP stdio y generador del dashboard.
│   ├── package.json
│   ├── server.js            ← Servidor JSON-RPC, 8 tools, ledgers locales de calidad y uso.
│   ├── dashboard-gen.js     ← Generador del dashboard (modo local y showcase público).
│   ├── dashboard-ui.js      ← Estilos, íconos, gráficos y escape del dashboard (sin red ni scripts).
│   ├── run-command.js       ← Ejecuta los comandos de verificación con límite de tiempo.
│   ├── git.js               ← Ejecuta git desde carpetas del PATH fuera del proyecto, sin shell.
│   └── sdd-gl-mcp-spec.md   ← Esquemas de tools y configuración por cliente.
├── assets/
│   ├── sdd-gl-cover.png
│   └── sdd-gl-demo.gif      ← GIF de la demo de la CLI (se regenera desde scripts/demo/).
├── examples/
│   └── contracts/           ← Contratos showcase públicos (curados y resueltos).
├── contracts/               ← Specs de trabajo locales (gitignored — privadas).
├── scripts/
│   ├── release.js           ← Sube la versión en manifiestos y badges, y verifica la deriva.
│   └── demo/                ← Tape de VHS y fixtures que graban assets/sdd-gl-demo.gif.
├── test-sandbox/            ← 15 suites: core, CLI, métricas, uso, CI, interop y fixtures.
├── .claude/
│   ├── agents/              ← 6 adaptadores de agente (español).
│   └── commands/            ← 6 comandos slash.
├── .agents/skills/          ← 14 skills (orquestadores y agentes, inglés).
└── .github/workflows/
    └── test.yml             ← CI: suite, chequeo de 8 tools, handshake stdio, árbol limpio.
```

---

## Plan de Desarrollo (Roadmap)

### Versión 0.1.0 — Núcleo Inicial (Publicada)
- [x] Máquina de estados fundamental Gate/Loop y modelo de gobernanza selectiva.
- [x] Inferencia de criterios de completitud y escalado mediante Ambiguity Log.
- [x] Persistencia de estado ítem por ítem y recuperación ante interrupciones.
- [x] Cuatro agentes integrados y comandos base (`/sdd-feature`, `/sdd-fix`, `/sdd-status`).

### Versión 0.2.0 — Multiplataforma y Resiliencia Arquitectónica (Publicada)
- [x] Soporte nativo para Google Antigravity CLI e IDE (`AGENTS.md` + 9 habilidades especializadas).
- [x] Checklists diferenciados en Gate para Features (`FEAT`) vs. Bugfixes (`FIX`).
- [x] Límite de reintentos del revisor (máximo 1 ciclo guiado para eliminar bucles infinitos).
- [x] Manejo de escalado directo para estados `BLOCKED` (Coder) y `NOT_WRITABLE` (Tester).

### Versión 0.3.0 — Gobernanza Adaptativa, Glass Box y Especificación MCP (Publicada)
- [x] Gobernanza Adaptativa en Gate (`GATE-EXPRESS` vs. `GATE-STRICT`).
- [x] Glass Box Loop con trazas de auditoría en `.sdd/runs/[ID]-[timestamp].md`.
- [x] Presets Oficiales de Stacks (Spring Boot, FastAPI, TypeScript).
- [x] Especificación formal del estándar Model Context Protocol (MCP).

### Versión 0.4.0 — Verificación en Capas (AC/DC), Reparación Automática y Servidor MCP Ejecutable (Publicada)
- [x] **Protocolo de Verificación en Capas (Capa AC/DC)**: 4 capas de verificación (`functional`, `static`, `security`, `arch`) en formato tabular de una sola línea.
- [x] **Agente de Reparación Rápida (`solve-agent`)**: Autorreparación de hallazgos locales de sintaxis, tipado y lint en $\le 3$ intentos.
- [x] **Agente Verificador (`verifier-agent`)**: Ejecución autónoma de verificaciones estáticas, de seguridad y arquitectura.
- [x] **Métricas de Calidad (`/sdd-metrics`)**: Cálculo en tiempo real de First-Pass Quality Rate (FPQR) y reintentos vía `.sdd/metrics.json`.
- [x] **Auditoría de Trazabilidad (`/sdd-audit`)**: Detección automática de requisitos huérfanos y código de dominio no especificado.
- [x] **Servidor MCP Ejecutable (`sdd-gl`)**: Servidor JSON-RPC estándar en `mcp/server.js` con soporte para todas las herramientas.
- [x] **Constitución del Proyecto (`CONSTITUTION.md`)**: Guardrails de arquitectura y seguridad no negociables.

### Versión 0.5.x — Interop, ledgers honestos, atomicidad y CLI real (Publicada)

- [x] **Interop con skills de comportamiento** (`protocol/interop.md`): precedencia del protocolo, enrutado de "preguntar" por el Ambiguity Log, ancla de trazabilidad, no-recorte del ceremonial y subordinación del cierre.
- [x] **Supuestos inferidos** (`AS-XX`): cada inferencia del requirements agent queda registrada y debe confirmarse antes de aprobar.
- [x] **Ledger determinista del Loop**: `sdd_step_loop` construye el mapa, reclama ítems y registra resultados reales; se eliminó el PASS simulado.
- [x] **Telemetría honesta**: `.sdd/metrics.json` y `.sdd/usage.json` son las únicas fuentes; el dashboard dice "sin datos" en lugar de inventar cifras.
- [x] **Línea de comandos**: `sdd init/status/new/validate/next/report/approve/loop/graph/sync/doctor`, con `--json`, códigos de salida estables y sin efectos en lectura.
- [x] **Contratos atómicos**: User Story obligatoria de un solo objetivo y presupuesto calibrado (`STORY_*`, `BUDGET_EXCEEDED`) con waivers explícitos.
- [x] **Formato neutro**: alias de secciones en inglés y español, tipo por front-matter y contratos resueltos por ID.
- [x] **CI** (`.github/workflows/test.yml`): suite, chequeo de 8 tools, handshake stdio y árbol limpio.
- [x] **Eventos de corrida estructurados**: `.sdd/runs/<ID>/events.ndjson` para informes y analítica futura.
- [x] **Grafo `depends_on`**: `sdd graph` ordena la ejecución y detecta ciclos; `sdd next` lo respeta.
- [x] **`sdd split`**: propone el corte de un contrato sobredimensionado por componente o por presupuesto, y `--write` crea los borradores DRAFT.
- [x] **Guarda de plantilla**: un DRAFT que todavía tiene texto de plantilla (`[completar]`, `[context]`) queda `INCOMPLETE`.
- [x] **`sdd review`**: heatmap de cobertura por contrato. Un criterio cuenta solo si un test que nombra el contrato lo cita en su título, así dos contratos que comparten `BR-001` no se absorben la cobertura.
- [x] **Invalidación por criterio**: cada criterio guarda un hash de su texto; editar una regla reabre solo ese ítem, una regla nueva se agrega y una eliminada se quita. Un cambio en el Main Flow reinicia sus cuatro filas de capa.

### Versión 0.6.0 — Paquete publicable (Listo)

- [x] `files`, `repository`, `engines` y `publishConfig` curados; `prepublishOnly` corre la suite antes de publicar.
- [x] Un test verifica que el tarball lleve la herramienta y nunca `contracts/`, `.sdd/` ni `test-sandbox/`.
- [x] Publicado en npm como `sdd-gl` desde la 0.6.0. Las próximas versiones siguen `docs/DEPLOY.md`.

### Backlog de Ideas
- [ ] Integración nativa con sistemas de tickets e incidencias (GitHub Issues, Linear, Jira).
- [ ] Paralelización multiagente para agilizar el procesamiento en contratos con un alto volumen de criterios.
- [ ] Modo de simulación (`dry-run`) para previsualizar el comportamiento del Loop sin escribir código.

---

## Contribuir

SDD-GL se encuentra en una etapa de desarrollo activo y abierto a mejoras. Valoramos especialmente las contribuciones en las siguientes áreas:

1. **Reportes de Casos no Cubiertos**: Si identificas un escenario donde el protocolo de Gate/Loop falle o actúe de manera inconsistente, abre un *issue* describiendo detalladamente el contrato de origen, el comportamiento obtenido y el esperado.
2. **Presets de Stacks**: Diseños de agentes adaptados (`coder-agent.md` y `tester-agent.md`) optimizados para tecnologías concretas.
3. **Evolución del Formato del Contrato**: Propuestas de extensión de la tabla de inferencia para dar soporte a nuevos criterios lógicos en las especificaciones.

Para contribuir, realiza un fork del repositorio, crea una rama temática (feature branch) y envía un *Pull Request* con una descripción clara del caso que resuelve.

---

## Licencia

Este proyecto se distribuye bajo la [Licencia MIT](LICENSE). Consulta el archivo adjunto para más información.

Copyright © 2026 [Gerardo Maidana](https://github.com/CharlyZeta) ([LinkedIn](https://www.linkedin.com/in/gerardomaidana)).

---

*Nota: SDD-GL converge de manera independiente con patrones metodológicos que se están formalizando en el ecosistema de desarrollo moderno (como la iniciativa AIUP de Simon Martinelli). La diferencia fundamental radica en que SDD-GL está optimizado para el desarrollador en solitario, donde un esquema de gobernanza selectiva aporta mayor agilidad que un modelo de aprobación colegiado.*

---

## Integración con Antigravity CLI y Antigravity IDE

SDD-GL cuenta con soporte nativo para **Antigravity CLI** y **Antigravity IDE**, compartiendo exactamente el mismo núcleo metodológico y de protocolo. Únicamente varían las rutas de despliegue y las envolturas (wrappers) de comandos.

### Configuración en Antigravity CLI (`agy`)

#### Instalación Global (Disponible para cualquier proyecto)
Clona el repositorio en la carpeta de extensiones globales de Antigravity:
```bash
git clone https://github.com/CharlyZeta/sdd-gl ~/.gemini/antigravity-cli/plugins/sdd-gl
```
Verifica la correcta carga de comandos listando las habilidades instaladas:
```bash
agy /skills
# Deberías visualizar: sdd-gate, sdd-loop, sdd-feature, sdd-fix y sdd-status.
```

#### Instalación Local (Por proyecto)
Si prefieres integrarlo a nivel del espacio de trabajo:
```bash
mkdir -p .agents/skills
git clone https://github.com/CharlyZeta/sdd-gl /tmp/sdd-gl
cp -r /tmp/sdd-gl/.agents/skills/* .agents/skills/
cp -r /tmp/sdd-gl/protocol .
cp /tmp/sdd-gl/AGENTS.md .
mkdir -p contracts
```

### Integración con Antigravity IDE
Los componentes alojados en el directorio `.agents/skills/` son leídos e incorporados de manera automática por Antigravity IDE al indexar el proyecto. Utiliza la estructura indicada en la instalación local.

### Interacción y Ejecución en Antigravity
El flujo es idéntico a Claude Code. Puedes utilizar comandos explícitos:
```
/sdd-feature "Nueva funcionalidad de pagos"
/sdd-fix "El saldo no se actualiza cuando falla el pago"
/sdd-status
```
Adicionalmente, Antigravity soporta detección de intención mediante lenguaje natural, traduciendo tus peticiones a la habilidad correcta:
* *"Quiero iniciar una nueva funcionalidad para transferencias internacionales"* → Dispara `/sdd-feature`.
* *"El contrato FEAT-0002 ha sido aprobado, inicia la implementación"* → Dispara `/sdd-loop`.

### Equivalencias Técnicas del Entorno

| Aspecto | Claude Code | Entorno Antigravity |
| :--- | :--- | :--- |
| **Orquestador Principal** | `CLAUDE.md` | `AGENTS.md` |
| **Definición de Comandos** | `.claude/commands/*.md` | `.agents/skills/*/SKILL.md` |
| **Definición de Agentes** | `.claude/agents/*.md` | `.agents/skills/*/SKILL.md` |
| **Mapeo de Activación** | `/comando` explícito | Comandos explícitos o detección de lenguaje natural |
| **Modelo Recomendado** | Cualquier modelo de frontera actual con tool calling (familia Claude, Gemini, GPT) |
| **Protocolo Operativo** | Carpeta `protocol/` (Idéntico) | Carpeta `protocol/` (Idéntico) |
| **Ubicación de Contratos**| Carpeta `contracts/` (Idéntico) | Carpeta `contracts/` (Idéntico) |

El protocolo (Gate/Loop/Contract) es 100% portable. Lo que cambia entre plataformas es solo la capa de integración con el agente, no la lógica del proceso.

