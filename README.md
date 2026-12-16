# GeoTrigger 0.2.1

[![Add GeoTrigger to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fbuuuudzik%2FHA-GeoTrigger)

[Polski](#polski) · [Deutsch](#deutsch) · [Español](#español) · [Français](#français) · [Italiano](#italiano) · [Português](#português)

Add the repository above, install and start GeoTrigger, then open its administrator panel. The empty view shows a demo. Choose **Car** or **GPS tracker**, select a position entity with numeric `latitude` and `longitude` attributes and name at least one place. Click the map and set two radii in metres. Save. The car can also use a destination with the same attributes, an occupancy sensor (only `on` allows requests when configured) and a gear sensor.

| Movement or change | Request |
|---|---|
| Outside or horizon → near or directly inside | Open, optionally requiring a destination within tolerance at that instant |
| Inside → near, horizon or outside | Close |
| Car inside, gear changes to D or P with gear mode enabled | D opens, P closes independently of destination |
| First fix, reconnect, unavailable GPS, destination or occupancy change alone | None |

A repeated request of the same kind for the same place and device is suppressed for 30 seconds. GPS jumps may cross both circles. The app does not check gate state or control hardware. Keep physical safety interlocks and permission checks in the receiving system.

## Home Assistant

The app creates REST state entities on connection and configuration changes. They have no registry entry. Initial state is `idle`, then the UTC timestamp of the last request. Renaming changes IDs. Select the corresponding sensor below in a state trigger. Ignore initial creation and resets. This example writes to the logbook.

```yaml
alias: GeoTrigger demo
triggers:
  - trigger: state
    entity_id:
      - sensor.car_lodz_1_place_dom_open_request
      - sensor.car_lodz_1_place_dom_close_request
      - sensor.tracker_gps_place_dom_open_request
      - sensor.tracker_gps_place_dom_close_request
conditions:
  - condition: template
    value_template: >-
      {{ trigger.from_state is not none and trigger.to_state is not none
         and trigger.to_state.state != trigger.from_state.state
         and as_timestamp(trigger.to_state.state, none) is not none }}
actions:
  - action: logbook.log
    data:
      name: GeoTrigger
      message: "{{ trigger.entity_id }}"
```

For every car and tracker, the app also publishes:

- `sensor.car_lodz_1_place_dom_proximity_zone` — `inside`, `near`, `horizon`, `outside`. Missing GPS makes the sensor unavailable. Set `inside < near < horizon`. Existing places default to max(1000 m, 3 × near). Entering horizon alone never opens the gate.
- `sensor.car_lodz_1_place_dom_proximity_trend` — `approaching` or `departing` for a decrease or increase of at least 5 m between GPS readings, `stable` for smaller changes and `unknown` without two valid fixes.

**Journey log** opens on a map with command markers and a time slider. Choose the place, local start and end times (inclusive minutes), or switch to List. The horizon filter starts enabled. Use ↻ to refresh. The app retains 500 entries locally plus a separate 500 samples outside horizon. Open GPS to replay up to 60 points in the preceding 15 minutes. Map tiles come from OpenStreetMap, which receives the IP and tile area. **Settings** includes language, JSON configuration backup and drag-and-drop restore. History is excluded.

Optional read-only cards require **Install widgets**, adding `geo_trigger:` to configuration.yaml, restarting Core and registering `/local/geo_trigger/geo-trigger.js` as a dashboard JavaScript module. Settings checks the files and running integration separately. Each ordinary user needs read permission on every source of a displayed device. Admin-only mode hides both cards from ordinary users.

```yaml
type: custom:geo-trigger
```
```yaml
type: custom:geo-trigger-zone
zone: Dom
```

## Polski

Dodaj repozytorium przyciskiem u góry, zainstaluj i uruchom GeoTrigger. W panelu administratora zobaczysz demo. Dodaj samochód albo geolokalizator z encją pozycji (liczbowe atrybuty `latitude` i `longitude`). Nazwij miejsce, kliknij środek na mapie, ustaw promienie w metrach i zapisz. Wejście z zewnątrz do „near” wysyła otwarcie, opuszczenie „inside” zamknięcie. Działa też przy przeskoczeniu obu granic. Pierwszy pomiar i powrót GPS nie wyzwalają żądań.

Dla auta możesz wymagać obecności (`on`) oraz celu w podanej tolerancji w chwili przyjazdu. Cel musi mieć takie same atrybuty GPS. Zmiana na D lub P wewnątrz miejsca otwiera lub zamyka niezależnie od celu. Powtórzenie tego samego żądania jest blokowane przez 30 s. Sensor zmienia stan z `idle` na czas UTC i zachowuje ostatni znacznik. Zmiana nazwy zmienia ID. Przykład YAML powyżej zapisuje żądanie w dzienniku HA. Sprawdzanie stanu bramy i zabezpieczenia pozostają po stronie odbiorcy.

Dla każdego miejsca auta i geolokalizatora powstają dodatkowe sensory. Przykładowo `sensor.car_tesla_place_dom_proximity_zone` zwraca `inside`, `near`, `horizon` lub `outside`. Brak GPS oznacza niedostępność. Promień horyzontu musi przekraczać „near”. Domyślnie wynosi 1000 m lub trzykrotność „near” zależnie od tego, która wartość jest większa. Sam wjazd w horyzont nie otwiera bramy. Sensor `sensor.car_tesla_place_dom_proximity_trend` porównuje odległość od miejsca w dwóch kolejnych pomiarach GPS. Spadek o co najmniej 5 m oznacza `approaching`, wzrost o co najmniej 5 m `departing`, mniejsza zmiana `stable`, a brak pary pomiarów `unknown`.

Dziennik tras otwiera mapę z osią czasu i znacznikami komend. Wybierz miejsce i zakres lokalnego czasu z uwzględnieniem obu skrajnych minut. Przełączanie mapy i listy zachowuje filtry. Domyślnie widać punkty w granicach horyzontu. Odświeżysz dane przyciskiem ↻. Dziennik przechowuje lokalnie 500 wpisów oraz osobno 500 odczytów poza horyzontem. GPS pokazuje do 60 punktów z ostatnich 15 minut. OpenStreetMap otrzymuje adres IP i obszar mapy. Ustawienia zawierają język, kopię JSON bez historii i przywracanie przez przeciągnięcie pliku. Opcjonalne karty wymagają instalacji w Ustawieniach, wpisu `geo_trigger:` w configuration.yaml, restartu Core i dodania modułu JS podanego wyżej. Zwykły użytkownik musi mieć odczyt wszystkich źródeł urządzenia. Tryb administratora blokuje obie karty dla pozostałych osób.

## Deutsch

Füge das Repository oben hinzu und installiere und starte GeoTrigger. Wähle Auto oder GPS-Tracker, eine Position mit den Attributen latitude und longitude und einen benannten Ort. Klicke auf die Karte und speichere beide Radien in Metern. Eintritt in „near“ fordert Öffnen an, Austritt aus „inside“ Schließen. Beim Auto sind Anwesenheit (on), Zieltoleranz bei Ankunft und D/P im Innenkreis optional. Der Sensor wechselt von idle zum UTC-Zeitstempel. Siehe YAML oben. Das Fahrtenbuch zeigt die Route. Einstellungen bieten Sprache, JSON-Sicherung und Karten. Für Karten geo_trigger: eintragen, Core neu starten und das JS-Modul registrieren.

## Español

Añade el repositorio, instala e inicia GeoTrigger. Elige coche o localizador, posición con atributos latitude y longitude y un lugar con nombre. Pulsa el mapa y guarda ambos radios en metros. Entrar en «near» solicita abrir y salir de «inside» solicita cerrar. El coche admite presencia (on), tolerancia del destino al llegar y D/P dentro. El sensor pasa de idle a la hora UTC. Consulta el YAML anterior. Trayectos muestra la ruta. En Ajustes encontrarás idioma, copia JSON y tarjetas. Para las tarjetas añade geo_trigger: a la configuración, reinicia Core y registra el módulo JS.

## Français

Ajoutez le dépôt, installez et démarrez GeoTrigger. Choisissez voiture ou balise, une position avec les attributs latitude et longitude et un lieu nommé. Cliquez sur la carte et enregistrez les deux rayons en mètres. Entrer dans « near » demande l’ouverture, sortir de « inside » demande la fermeture. La voiture accepte la présence (on), la tolérance de destination à l’arrivée et D/P à l’intérieur. Le capteur passe de idle à l’heure UTC. Voir le YAML ci-dessus. Trajets affiche le parcours. Réglages propose langue, sauvegarde JSON et cartes. Pour les cartes, ajoutez geo_trigger: à la configuration, redémarrez Core et enregistrez le module JS.

## Italiano

Aggiungi il repository, installa e avvia GeoTrigger. Scegli auto o localizzatore, posizione con attributi latitude e longitude e un luogo con nome. Clicca sulla mappa e salva entrambi i raggi in metri. Entrare in «near» richiede apertura, uscire da «inside» richiede chiusura. Per l’auto sono opzionali presenza (on), tolleranza della destinazione all’arrivo e D/P all’interno. Il sensore passa da idle all’ora UTC. Vedi YAML sopra. Percorsi mostra il tragitto. Impostazioni offre lingua, backup JSON e schede. Per le schede aggiungi geo_trigger: alla configurazione, riavvia Core e registra il modulo JS.

## Português

Adicione o repositório, instale e inicie o GeoTrigger. Escolha carro ou localizador, posição com atributos latitude e longitude e um local com nome. Clique no mapa e guarde os dois raios em metros. Entrar em «near» pede abertura, sair de «inside» pede fecho. No carro pode usar presença (on), tolerância do destino à chegada e D/P no interior. O sensor passa de idle à hora UTC. Veja o YAML acima. Percursos mostra o trajeto. Definições inclui idioma, cópia JSON e cartões. Para os cartões adicione geo_trigger: à configuração, reinicie o Core e registe o módulo JS.
