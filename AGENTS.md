# Paperless Mobile – Regeln für Agents

iOS-App (iPhone/iPad, Liquid Glass) für Paperless-ngx und das Redesign mit Studienplaner.
Expo SDK 58, expo-router, TypeScript strict.

## Harte Regeln

1. **Läuft dauerhaft in Expo Go (SDK 58).** Nur Pakete, die in Expo Go SDK 58 enthalten sind
   (`npx expo install …`), oder reine JS-Pakete (z. B. `pdf-lib`). Keine eigenen nativen Module,
   kein `expo prebuild`, keine Config-Plugins mit nativem Code.
2. **UI-Sprache Deutsch**, auch Fehlermeldungen, Accessibility-Labels und Toasts.
3. **Farben nur über Tokens.** Hex-/rgb()-Literale sind außerhalb von `src/theme/**` verboten
   (ESLint `no-restricted-syntax`). Farben kommen aus `useTheme().colors`, abgeleitete aus
   `src/theme/colorUtils.ts` (`mixHex`, `hexWithAlpha`, `correspondentColor`, `studiumTileColors`,
   `contrastTextForBg`). Neue Farbe → Token in `src/theme/tokens.ts` (hell + dunkel).
4. **Paperless API v10.** Immer `/api/…/` mit abschließendem Slash; Header `Authorization: Token …`
   und `Accept: application/json; version=10` setzt `ApiClient`. Nie `fetch` direkt, sondern
   `useApi().paperless` / `useApi().studium` / `useApi().client`.
5. **Studium-API-Level-Gate.** `GET /api/studium/meta/` → `{ api_level: 2 }`. Alte Server antworten
   evtl. mit 200 + HTML. Status `'unknown' | 'outdated' | 'ok'` bleibt getrennt (unknown ≠ veraltet).
   `?dry_run=1`, `?dismissed=1` und `assignments/manual/` **nur** bei `apiLevel >= 2` – die
   Funktionen in `src/api/studium.ts` prüfen das selbst; nie an ihnen vorbei aufrufen.
6. **Datum.** Nie `new Date('YYYY-MM-DD')` (UTC-Verschiebung). `parseDateKey`/`toDateKey`
   (`src/studium/utils.ts`, re-exportiert aus `src/lib/format.ts`), Tagesschlüssel per
   `iso.slice(0, 10)`.
7. **Server.** Standard `https://paperless.pi` (Produktiv). Presets: `https://paperless-r.pi`
   (Redesign Release), `http://100.120.88.96:8091` (Dev). Zugangsdaten: nur das Token in
   `expo-secure-store`, nie das Passwort.
8. Am Pi und am Release-Server (`:8090`, `paperless.pi`-UI) wird nichts geändert; siehe
   `../CLAUDE.md`.

## Aufbau

```
src/app/            Routen (expo-router). Dünne Re-Exports von src/screens/* – nicht ändern,
                    außer eine neue Route kommt dazu.
  _layout.tsx       Provider, Auth-Guard (Stack.Protected), Stack mit Sheet-/Page-Optionen
  (tabs)/_layout.tsx  NativeTabs: Übersicht, Dokumente, Studium (Badge), Ablage, Suche
src/screens/        Ein Bildschirm pro Datei (<Name>Screen.tsx). Hier wird gebaut.
src/components/     UI-Kit (Barrel index.ts): GlassSurface/GlassPill/GlassCircleButton, Text, Icon,
                    Button, Chip, StatusBadge, ScreenContainer, SheetContainer, SheetHeader,
                    InsetList/ListRow/Section, SegmentedControl, TextField, Banner, EmptyState,
                    ConfirmModal, Toast, DocumentThumbnail, BottomAccessoryBar, PlaceholderScreen
src/theme/          Tokens (aus --rd-* des Web-Redesigns), colorUtils, sfSymbols (ICONS), ThemeProvider
src/api/            http.ts (rein), client.ts (ApiClient, Upload/Download), paperless.ts, studium.ts, types.ts
src/lib/            reine Logik: format, filterRules, documentGroups, versionInbox, quickMerge,
                    taskTracking, serverPresets, authStorage, taxonomyKinds, haptics
src/studium/        Port der Studium-Logik des Web-UI (utils, candidates, assignUtils, problemsUtils,
                    eventsFilters, settingsUtils)
src/state/          AuthContext (Session, API), TaxonomyContext (Stammdaten), AppStateContext
                    (Jobs, Mehrfachauswahl, Revisionen/invalidate, Studium-Badge, Versions-Inbox)
```

### Routen → Screens

| Route | Screen | Darstellung |
|---|---|---|
| `(tabs)/(home)` | `HomeScreen` | Tab |
| `(tabs)/dokumente` | `DocumentsScreen` | Tab |
| `(tabs)/studium` | `StudiumScreen` | Tab, Badge = `studiumProblemCount` |
| `(tabs)/mehr` | `AblageScreen` | Tab |
| `(tabs)/suche` | `SearchScreen` | Tab (`role="search"`) |
| `login` | `LoginScreen` | nur abgemeldet |
| `dokument/[id]` | `DocumentDetailScreen` | Page |
| `upload` | `UploadScreen` | Sheet [0.6, 1] |
| `merge` | `MergeScreen` | Sheet [0.6, 1] |
| `version-inbox` | `VersionInboxScreen` | Page |
| `studium-event/[id]` | `StudiumEventScreen` | Sheet [0.6, 1] |
| `studium-assign` | `StudiumAssignScreen` | Sheet [1] |
| `studium-settings` | `StudiumSettingsScreen` | Page |
| `stammdaten/[kind]` | `TaxonomyScreen` | Page (`kind` ∈ `TAXONOMY_KINDS`) |
| `papierkorb` | `TrashScreen` | Page |
| `aufgaben` | `TasksScreen` | Sheet [0.6, 1] |
| `einstellungen` | `SettingsScreen` | Page |

Page = `ScreenContainer` mit `header.leading` Zurück-Button. Sheet = `SheetContainer` mit
`SheetHeader`, eingepackt in `<ToastProvider inSheet>`. Tab = `ScreenContainer` mit großem Titel.

### Parallel arbeiten

- Jeder Delegate besitzt seine `src/screens/<Name>Screen.tsx` (plus neue Dateien unter
  `src/screens/<bereich>/` oder `src/features/<bereich>/`). `_layout.tsx`, Routen-Dateien und
  fremde Screens nicht anfassen.
- Gemeinsame Bausteine (`src/components`, `src/state`, `src/api`, `src/theme`) nur erweitern,
  nicht umbauen; neue Komponenten in eigene Dateien + Export im Barrel.
- Nach Änderungen an Daten `useAppState().invalidate('documents' | 'studium' | 'versions' | 'tasks')`
  aufrufen; Listen hängen per `useRevision(key)` daran.
- Upload/Merge laufen als Jobs über `useAppState().startUpload/startMerge/startVersionUpload`
  (Fortschritt erscheint in der Bottom-Accessory). Mehrfachauswahl: `startSelection`,
  `registerSelectionActions`.

## Prüfen

```sh
npm run typecheck   # tsc --noEmit, 0 Fehler
npm run lint        # expo lint (inkl. React-Compiler-Regeln), 0 Fehler
npm test            # node --test mit nativem TS-Stripping (src/**/__tests__/*.test.ts)
```

Tests importieren nur reine Module (kein react-native/expo zur Laufzeit; Typen per
`import type`, keine enums/Parameter-Properties). Matcher: `src/testing/expect.ts`.
Assets neu erzeugen: `python3 scripts/generate-assets.py`.

## Keine sensiblen Daten (harte Regel)

Dieses Repo ist öffentlich. Es darf **nie** etwas Sensibles gepusht oder in Tests verwendet werden, auch nicht
kurz oder auf einem Nebenbranch: Gelöschtes bleibt über Historie, Actions-Ergebnisse und Kopien abrufbar.

- Sensibel sind Passwörter, Tokens, Schlüssel, `.env`-Dateien, echte Dokumente, Datenbanken, Exporte, Screenshots
  mit echten Daten, Namen, Adressen, Mailadressen, Nutzer-IDs und Gesundheits- oder Studiendaten.
- Tests nutzen ausschließlich erfundene Daten und nie einen echten Server oder ein echtes Konto.
- Vor jedem Push den kompletten Diff lesen. `scripts/ios-sim.sh` prüft zusätzlich automatisch
  (`scripts/ios-sim/check-public.sh`). Die Prüfung erkennt nur typische Muster, sie ersetzt das Lesen nicht.
  Schlägt sie an, die Daten entfernen und nicht die Prüfung umgehen.
- Im Zweifel nicht pushen und nachfragen.

## iPhone-Simulator (für Agents)

Auf dem Lifebook gibt es keinen iOS-Simulator. `scripts/ios-sim.sh` startet die App stattdessen auf
einem Mac bei GitHub Actions, bedient sie mit [Maestro](https://docs.maestro.dev) und lädt Screenshots
und Logs nach `.ios-sim/<run-id>/`.

```sh
scripts/ios-sim.sh                                    # alle Flows in .maestro/
scripts/ios-sim.sh .maestro/mein-test.yaml            # nur dieser Flow
scripts/ios-sim.sh --device "iPhone 17 Pro Max"       # anderes Gerät
scripts/ios-sim.sh --video …                          # zusätzlich Video (langsamer)
scripts/ios-sim.sh --no-wait …                        # nur starten, gibt die Run-ID aus
scripts/ios-sim.sh --fetch <run-id>                   # später warten und Ergebnisse holen
```

1. Flow in `.maestro/` schreiben (Vorlage: `smoke.yaml`), mit `takeScreenshot` an jeder wichtigen Stelle.
   Elemente über sichtbaren Text oder `accessibilityLabel` ansprechen. Der Text muss ganz passen (Regex);
   bei Knöpfen mit Icon gehört das Icon-Zeichen dazu, also z. B. `".*, Start"`. Eingabefelder brauchen eine `testID` (Flow: `id: …`), ein Tipp auf die Beschriftung reicht nicht.
2. Skript im Hintergrund starten. Es dauert etwa 15 Minuten, nach Änderungen an Paketen, `app.json` oder
   Icons 25 bis 35, weil die App dann neu gebaut wird.
3. Screenshots ansehen, nicht nur auf „success" achten. Bei Fehlern helfen `maestro.log`, `app.log`,
   `screenshots/*-FAILED-*.png` und `*-FAILED-elements.json` (Elemente auf diesem Bildschirm).

**Alles daran ist öffentlich.** Der aktuelle Arbeitsstand (versionierte und mit `git add` vorgemerkte Dateien
sowie `.maestro/`) wird auf den Branch `sim/run` im öffentlichen Repo gepusht, auch ohne Commit. Ergebnisse
liegen 3 Tage öffentlich bei GitHub. Es gilt „Keine sensiblen Daten".
`sim/run` nicht löschen, daran hängt der Build-Cache.

Die App spricht dort mit `scripts/ios-sim/mock-server.mjs` (erfundene Dokumente, Login `demo` mit beliebigem Passwort, nur `falsch` wird abgelehnt), nie mit
einem echten Paperless. Login im Flow: `- runFlow: common/login.yaml`. Fehlende Endpunkte stehen in
`mock-server.log` als `NOT MOCKED` und werden im Mock-Server ergänzt. `expo prebuild` läuft nur auf dem
GitHub-Mac; Regel 1 (Expo Go) gilt weiter.
