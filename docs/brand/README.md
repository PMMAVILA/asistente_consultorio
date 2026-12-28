# Marca DentAssist

Identidad actual de la plataforma, la que usa la portada en https://dentassist-plataforma.vercel.app.
Es la base para el futuro kit de branding.

## Logo

El logo es un diente amigable que sostiene una tableta con gráficos. Representa al consultorio digital: cercano para pacientes y claro sobre lo que es, un software.

Los archivos están en `public/brand/` y también se pueden abrir en la web, en `/brand/<archivo>`.

| Archivo | Uso |
|---|---|
| `dentassist-simbolo.svg` | Símbolo a color. Es el uso principal. |
| `dentassist-logo-horizontal.svg` | Símbolo y palabra «dent**assist**». La palabra usa Space Grotesk; para imprimir, conviértela a contornos. |
| `dentassist-icono-app.svg` | Ícono de app con fondo niebla redondeado. |
| `dentassist-simbolo-mono.svg` | Una sola tinta (azul noche), para sellos, boletas o impresión en un color. |
| `dentassist-simbolo-blanco.svg` | En blanco, sobre fondos azul láser o fotos oscuras. |

El favicon de la plataforma es `public/dentassist.svg`.

Reglas de uso:

- La palabra se escribe siempre en minúsculas: «dent» en azul noche y «assist» en azul láser.
- Alrededor del logo deja libre, como mínimo, el ancho de un ojo del personaje.
- No estires el logo ni le cambies los colores del personaje. Tampoco le agregues sombras ni degradados.
- El tamaño mínimo es 24 px en pantalla. En la pestaña del navegador (16 px) se usa tal cual.
- En la portada el personaje se anima: parpadea, la tableta se mece y las barras crecen. Si el sistema tiene activado «reducir movimiento», queda quieto.

## Paleta «Escáner intraoral»

Inspirada en el azul láser de los escáneres 3D, con un toque menta de «listo». Los fondos son claros y luminosos.

| Nombre | Hex | Uso |
|---|---|---|
| Láser | `#2E62FF` | Acento principal: botones, enlaces y la palabra «assist» |
| Láser oscuro | `#1F4FE0` | Botón al pasar el mouse |
| Señal | `#19D9A6` | Checks, estados «listo» y la barra destacada. No se usa para texto sobre blanco. |
| Niebla | `#E6EDFF` | Fondos suaves, bandas y fondo de íconos |
| Noche | `#0B1630` | Textos y títulos |
| Pizarra | `#4E5873` | Texto secundario |
| Línea | `#DFE4EC` | Bordes y divisores |
| Clínico | `#F5F7FA` | Fondo de secciones |
| Blanco | `#FFFFFF` | Fondo principal y tarjetas |
| Rubor | `#FF9E8F` | Mejillas del personaje |
| Coral | `#FF6A4D` | Foco del teclado y alertas |

Contraste: el texto blanco sobre láser y el láser sobre blanco cumplen 4,5:1 para texto normal.

Los mismos valores están en formato de datos en `docs/brand/paleta.json`. En el código, las variables de la portada están en `src/components/saas/saas.module.css`.

## Tipografía

- **Títulos y cifras:** Space Grotesk, peso 600–700, con interletrado un poco cerrado.
- **Textos:** Inter, peso 400–600.

## Exploraciones

El lienzo del pack de branding guarda las alternativas que se probaron: otros logos, otras paletas, ideas de animación y la cartilla de beneficios.
