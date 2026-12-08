# Regenerate assets/sdd-gl-demo.gif from the repo root:
#   docker build -t sddgl-vhs scripts/demo
#   docker run --rm -v "$PWD/scripts/demo":/assets:ro -v "$PWD/assets":/out -v "$PWD":/sdd:ro -w /assets sddgl-vhs demo.tape

Output "/out/sdd-gl-demo.gif"
Set Shell bash
Set FontSize 18
Set Width 1440
Set Height 720
Set Padding 24
Set Theme "Catppuccin Mocha"
Set TypingSpeed 45ms

Hide
Type "source /assets/setup.sh" Enter
Sleep 1s
Show

Type "# SDD-GL: el spec es el contrato. Gate decide, Loop ejecuta." Sleep 1.2s Enter
Type "sdd init" Sleep 400ms Enter Sleep 1.8s
Type `sdd new "Login con passkeys" --gate EXPRESS` Sleep 400ms Enter Sleep 2s
Type "clear" Enter
Type "# Gate: el spec todavia tiene texto de plantilla" Sleep 800ms Enter
Type "sdd validate FEAT-0001" Sleep 400ms Enter Sleep 2.5s

Hide
Type "node /assets/fill.js; clear" Enter
Sleep 500ms
Show

Type "# completo la spec (historia, flujos, BR, AC) y vuelvo a validar" Sleep 800ms Enter
Type "sdd validate FEAT-0001" Sleep 400ms Enter Sleep 2s
Type "sdd approve FEAT-0001 --yes" Sleep 400ms Enter Sleep 2.5s
Type "clear" Enter
Type "# Loop: cada criterio se reclama, se ejecuta y deja evidencia" Sleep 800ms Enter
Type "sdd loop FEAT-0001" Sleep 400ms Enter Sleep 3s
Type `sdd loop FEAT-0001 --pass --evidence "PasskeyLoginIT verde"` Sleep 400ms Enter Sleep 2.5s

Hide
Type "source /assets/finish.sh" Enter
Sleep 4s
Show

Type "sdd status" Sleep 400ms Enter Sleep 2.5s
Type `sdd report FEAT-0001 | sed -n '1,20p'` Sleep 400ms Enter Sleep 5s
