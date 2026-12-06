# store-screenshots-skill

[Read in English](README.md)

Un skill para agentes que convierte capturas sin marco de una app en imágenes listas para subir
a la **App Store** y a **Google Play**: fondo liso, un título corto de dos líneas, un subtítulo
y la captura real dentro de un marco de teléfono limpio y minimalista.

![Ejemplo para la App Store](docs/preview-appstore.png)

![Ejemplo para Google Play](docs/preview-play.png)

![Ejemplo de gráfico de funciones para Google Play](example/output/play/feature-graphic.png)

*Ejemplo: [GestoApp](https://gestoapp-gestograma-digital.github.io/gestoapp/), un gestograma
digital para obstetricia. Las capturas originales y la configuración están en
[`example/`](example).*

## Qué hace

- **App Store**: 1320 × 2868 (iPhone de 6,9"), con la isla dinámica y la barra de estado de iOS.
- **Google Play**: 1080 × 1920 (9:16, el tamaño que Play pide para sus recomendaciones con
  capturas grandes), con la cámara perforada en lugar del aspecto de iPhone.
- **Gráfico de funciones de Google Play** (*feature graphic*): 1024 × 500, el banner que Play
  exige para publicar, con el mismo estilo.
- **Varios idiomas** desde una sola configuración, con los textos y, si las tenés, las capturas
  de cada idioma. Puede escribir las carpetas de fastlane (`fastlane deliver` /
  `fastlane supply`) para subir las imágenes desde la terminal.
- Guarda PNG de 24 bits sin canal alfa, que aceptan las dos tiendas.
- Dibuja la barra de estado (9:41, señal, wifi y batería) en las capturas que no la tienen, como
  las de la versión web, o deja la que ya traen.
- Si un título no entra, lo achica en vez de cortarlo, y avisa.
- Revisa la configuración antes de dibujar: títulos o capturas que faltan, claves mal escritas,
  contraste del texto, una barra de estado que no se lee, capturas muy chicas o con forma rara,
  y los límites de cada tienda. `--check` hace solo eso.

El marco, la sombra y la disposición son fijos. **La fuente, los colores y los textos los elegís
vos**: el skill le indica al agente que los recomiende (la fuente y la paleta de tu app, o Geist
y un gris claro) y que siempre te pregunte antes de generar nada.

## Instalación

Hace falta Node.js 18 o más nuevo.

Con [Claude Code](https://claude.com/claude-code), copiá el skill a tu carpeta de skills, para
todos los proyectos o para uno solo:

```bash
git clone https://github.com/bautistaribotta/store-screenshots-skill.git
cp -r store-screenshots-skill/skills/store-screenshots ~/.claude/skills/         # todos los proyectos
cp -r store-screenshots-skill/skills/store-screenshots <tu-app>/.claude/skills/   # un proyecto
npm install --prefix ~/.claude/skills/store-screenshots   # o la copia del proyecto
```

Otros agentes que leen archivos `SKILL.md` pueden usar la misma carpeta.

## Uso

Pedile a tu agente algo como *«armá las capturas para la App Store y Google Play de mi app»* y
pasale las capturas sin marco. Te va a preguntar la fuente, los colores, los títulos y las
tiendas, va a escribir la configuración y va a generar las imágenes.

También lo podés correr a mano:

```bash
node skills/store-screenshots/scripts/frame.mjs example/config.json --check
node skills/store-screenshots/scripts/frame.mjs example/config.json
node skills/store-screenshots/scripts/frame.mjs example/config.json --only play
node skills/store-screenshots/scripts/frame.mjs example/config.json --only 1-quick-calc.png --out /tmp/prueba
```

El formato de la configuración está en [`SKILL.md`](skills/store-screenshots/SKILL.md) (en
inglés).

## Licencia

El código tiene [licencia MIT](LICENSE). La fuente Geist incluida es © The Geist Project
Authors, con la [SIL Open Font License 1.1](skills/store-screenshots/fonts/OFL.txt). Las
capturas de ejemplo son de GestoApp y se incluyen solo como demostración.
