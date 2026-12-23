# GeoTrigger 0.8.9

[![Add GeoTrigger to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fbuuuudzik%2FHA-GeoTrigger)

[Polski](#polski) · [Deutsch](#deutsch) · [Español](#español) · [Français](#français) · [Italiano](#italiano) · [Português](#português)

Open **Guide** for entity IDs and a logbook automation tailored to the selected place and device.

Add the repository, install GeoTrigger and open **Places**. Name a place, click the map and set the three radii in metres. In **Devices**, add a car or GPS tracker, select a position entity with numeric `latitude` and `longitude` attributes or a `location` (Android) / `Location` (iOS) pair (latitude, longitude) and check one or more places. Cars can use a destination with the same attributes, an occupancy sensor and a gear sensor. Enable P ↔ D/R and destination checks separately for each link.

## GPS motion in 0.7.0

Spinning wheels indicate driving; heat waves indicate driving detected within five minutes, not temperature. Cards and in-app previews show speed in km/h without a motion label. The marker shows the gear above the car. Parked cars face forward. During driving and for five minutes afterward, the car appears from the side. A smiling driver appears behind the windshield only when occupancy is detected.

The distance reads `13m` when stable and `~13m` when changing or when no previous reading is available.

Update the integration and restart Home Assistant Core. Each device gets one set of entities across all places. Replace `car_tesla` with the device prefix, for example `tracker_gps`.

| Entity | Meaning |
| --- | --- |
| `sensor.car_tesla_speed` | Estimated average speed in km/h between GPS fixes |
| `sensor.car_tesla_motion` | `stationary`, `walking` (up to 6 km/h) or `driving` (above 6 km/h) |
| `binary_sensor.car_tesla_driving` | On above 6 km/h or during a brief stop in D/R |
| `binary_sensor.car_tesla_driving_last_5_min` | On for five minutes after the latest driving fix, including across restarts |

Cars and trackers accept an optional external speed entity. Its value, including zero, takes precedence for two minutes. Invalid or stale input falls back to GPS. Supported units include km/h (also assumed without a unit), m/s, mph and knots. The sensor must not be a GeoTrigger speed output. Large upward GPS jumps await a second measurement.

The estimator averages GPS segments over time using HA update timestamps. Short intervals are combined to reduce spikes. After detected driving, a car in D/R retains driving status at 0 km/h for up to 60 seconds. Leaving both D and R ends the hold. Movement within reported GPS accuracy (minimum 3 m) counts as stationary. Speeds above 300 km/h are discarded. Current readings require two valid fixes within two minutes and become unavailable on signal loss or after two minutes without an update. The five-minute indicator records detections only. Cycling and GPS drift can also look like driving. These estimates do not control gate requests.

## Home Assistant registry in 0.4.0

1. Update and start the app. In its settings, choose **Install integration and widgets** if the integration files are missing or outdated.
2. Restart Home Assistant Core. Existing `geo_trigger:` YAML installations are imported automatically. Otherwise use **Settings → Devices & services → Add integration → GeoTrigger**.
3. Open **GeoTrigger** under Devices & services. Each linked car or tracker has four sensors per place. Each place has three shared sensors. The dashboard JavaScript resource is optional.

Until the first connection to the new integration, the app continues publishing legacy REST states. Once connected, Core owns the entities and marks them unavailable if the app disconnects. Keep the integration enabled. The existing entity IDs are requested on migration. An unrelated entity already owning an ID is left intact. Registry permissions govern access to the sensors independently of the card setting.

## Shared requests since 0.3.0

In **Settings**, set the timeout for open and close requests in whole minutes (default 15, minimum 1). Each request expires independently without triggering the opposite action. GPS updates and app restarts do not reset the timer. Changing the limit also affects active requests.

**Compare routes** on the history map overlays additional devices in separate colours. The main selection determines the zone rings and latest visit interval. All tracks use one time axis. Requests are grouped by place. A blocked request does not enter a queue. AutoEntry 0.3.5 and its updated integration can report actual waiting periods for new requests. An ended wait is not proof of movement.

**Update existing automations before switching over.** Request sensors hold the strings `"true"` and `"false"` instead of timestamps. Use the shared pair for a gate. Per-device sensors such as `sensor.car_tesla_place_dom_open_request` still identify each device. The combined `sensor.place_dom_command` reports `open`, `close` or `idle`. Choose one source of control to avoid duplicate actions.

| Event | Lifetime |
|---|---|
| Enter near from farther away | Open through near and horizon. Entering inside releases the approach request and cancels pending departure closing for that source. Only gear changes can request opening there. Parking in near during arrival closes the gate. A jump straight to inside does not open. |
| Resume driving after parking in near | A live P → D/R shift with confirmed occupancy arms a new approach. Two clear reductions in distance on fresh GPS fixes within Near request a resumed arrival. The configured destination filter still applies. |

**Devices → Location update intervals** compares the minimum, average and maximum interval, plus the sample count, for each location source. It uses valid updates received by the add-on, excludes Home Assistant disconnects and keeps the totals across restarts without backfilling history.
| Leave horizon before reaching inside | Close until returning within horizon. |
| Occupancy switches to off in near or horizon during arrival | Release the arrival request without requesting close. Unknown occupancy alone never triggers close. |
| P → D/R inside, gear mode enabled, occupancy sensor on | Open until leaving inside, P or loss of occupancy |
| D/R → P inside, gear mode enabled, occupancy sensor on | Close while parked inside with confirmed occupancy |
| Exit inside into near | Close until leaving the near ring or losing occupancy. A jump past near clears the request. |

Open has priority. When A leaves while B still requests open, A’s close is suppressed. B can request close when it leaves. Blocked requests never replay automatically. **Release** cancels a hold without sending an opposite request. Missing GPS clears requests. Position updates must be less than 45 seconds apart for trackers and 90 seconds apart for cars. Reported accuracy must be within both 50 m and the inside radius. After a gap a tracker needs two consecutive short intervals. An occupied car parked at a confirmed home can still open on P → D/R with an old position. On reconnection stored requests are checked against the current position. All car commands require a configured occupancy sensor reporting `on`. Losing confirmation cancels pending requests. GPS trackers remain independent. Arrival destination checks use the configured tolerance at entry. The app does not check gate state or control hardware. Keep physical interlocks in the receiving system.

Legacy places with matching name, centre and radii merge automatically. Conflicting geometries receive numbered names. Review IDs after migration or renaming.

## Home Assistant

```yaml
alias: GeoTrigger demo
triggers:
  - trigger: state
    entity_id:
      - sensor.place_dom_open_request
      - sensor.place_dom_close_request
    from: "false"
    to: "true"
actions:
  - action: logbook.log
    data:
      name: GeoTrigger
      message: "{{ trigger.entity_id }}"
```

For every car and tracker, the app also publishes:

- `sensor.car_lodz_1_place_dom_proximity_zone` — `inside`, `near`, `horizon`, `outside`. Missing GPS makes the sensor unavailable. Set `inside < near < horizon`. Existing places default to max(1000 m, 3 × near). Entering horizon alone never opens the gate.
- `sensor.car_lodz_1_place_dom_proximity_trend` — `approaching` or `departing` for a decrease or increase of at least 5 m between GPS readings, `stable` for smaller changes and `unknown` without two valid fixes.

**Journey log** defaults to the last 60 minutes and opens on a map with command markers and a time slider. **Today** uses local midnight through 23:59. **Last trip** searches all retained entries for the selected device and place, from entering horizon through the first outside fix, or through the latest record if no exit was observed. Choose the place, local start and end times (inclusive minutes), or switch to List. The horizon filter starts enabled. Use ↻ to refresh. The app migrates existing entries to SQLite on first start. Settings shows the database size and retention periods (30 days for GPS and 90 days for requests by default). GPS coordinates and trails expire even on retained requests. Cleanup runs on startup, hourly and when settings are saved. Stationary repeats are skipped for up to 15 minutes. The map and list show up to 1,000 records per page. Open GPS to replay up to 60 points in the preceding 15 minutes. Map tiles come from OpenStreetMap, which receives the IP and tile area. **Settings** includes language, JSON configuration backup and drag-and-drop restore. History is excluded.

For optional read-only cards, register `/local/geo_trigger/geo-trigger.js` as a dashboard JavaScript module. Settings checks the files and running integration separately. Each ordinary user needs read permission on every source of a displayed device. Admin-only mode hides all cards from ordinary users.

### Car icons

In **Settings → Dashboard**, use the interactive demo to preview all three cards. Change motion, gear, speed, direction, occupancy, navigation, distance, zone and connection status. The demo uses the first configured place’s thresholds. Icon uploads and edits in the demo are temporary and do not change device settings or send commands. Select **Reset demo** to discard them.

Edit a car to choose the classic set or a white 2022 Tesla Model Y Performance. Upload a PNG, JPEG or WebP for any of the six combinations of driving state and occupancy. Custom images replace the entire icon for that state, including animations. They are scaled to fit 96 × 68 px and saved in the configuration backup. Changing the set preserves overrides. Use **Revert** on an individual image to restore the current set, then save.

### Device and place cards (0.6.0)

Update the integration and restart Home Assistant Core. Refresh the dashboard. **Settings → Dashboard** shows examples and YAML for your configured devices and places. **Devices** and **Places** show the same live cards. A device card shows its distance and direction relative to each linked place. Add an optional `zone` to show just one. A place card lists all linked devices. Each band represents a configured zone, so widths are not to scale. A destination within the configured tolerance is shown by place name. An unmatched GPS destination is shown as another destination. Missing data is distinguished from a known empty car or an inactive route.

```yaml
type: custom:geo-trigger-device
device_id: car_tesla
```

```yaml
type: custom:geo-trigger
```
```yaml
type: custom:geo-trigger-zone
zone: Dom
```

## Polski

Po postoju w strefie **Blisko** zmiana P → D/R przy potwierdzonej obecności uzbraja dojazd. Dwa wyraźne zbliżenia według świeżych odczytów GPS w tej strefie zgłaszają wznowiony przyjazd. Ustawiony filtr celu nawigacji nadal obowiązuje.

W zakładce **Urządzenia** tabela porównuje minimalny, średni i maksymalny odstęp między prawidłowymi aktualizacjami lokalizacji oraz podaje liczbę zmierzonych odstępów. Statystyki są zapisywane, ale nie obejmują przerw w połączeniu ani danych historycznych sprzed aktualizacji.

Od wersji 0.8.1 zmiany P → D i P → R korzystają z jednej reguły wyjazdu. D → P i R → P uruchamiają odpowiednią regułę parkowania. Manewry D ↔ R oraz przejścia przez N nie generują dodatkowych poleceń. W historii widoczny jest rzeczywisty bieg.

W edycji auta lub lokalizatora można wybrać opcjonalną encję prędkości. Aktualny odczyt, także zero, ma pierwszeństwo. Po 2 minutach bez aktualizacji lub przy nieprawidłowym odczycie aplikacja korzysta z GPS. Jednostki obejmują km/h (także domyślnie), m/s, mph i węzły. Wybierz czujnik spoza GeoTrigger. Duże skoki szacowanej prędkości wymagają potwierdzenia kolejnym pomiarem.

**Porównaj trasy** na mapie historii dodaje kolejne urządzenia w osobnych kolorach. Główny wybór określa okręgi stref i zakres „Ostatniej trasy”. Suwak i odtwarzanie są wspólne. Znacznik pokazuje ostatnią widoczną pozycję danego urządzenia do wskazanej chwili. Kliknij komendę pod mapą, aby sprawdzić pierwszeństwo i źródło żądania.

**Pominięto, bez kolejki** oznacza, że GeoTrigger odrzucił CLOSE przy aktywnym OPEN. **Oczekiwanie** pochodzi z AutoEntry 0.3.5 po aktualizacji integracji. Dotyczy nowych żądań. Godzina przy opóźnieniu określa najwcześniejszy termin, a zakończenie oczekiwania nie potwierdza fizycznego ruchu. Historyczne wpisy sprzed aktualizacji nie mają tych danych.

Od wersji 0.8.0 atrybut `auto_entry` sensora `*_open_request` auta i miejsca przekazuje zdarzenie dla AutoEntry 0.3.0. Zainstaluj ponownie obie integracje i zrestartuj HA Core. Do odryglowania po powrocie potrzebne są aktywna obecność, włączona obsługa P ↔ D/R, rozpoznany przyjazd i zmiana D/R → P wewnątrz. Powrót do „inside” anuluje oczekujące zamknięcie bez ponownego otwierania.

Obracające się koła oznaczają jazdę, a fale ciepła — jazdę wykrytą w ostatnich 5 minutach, nie temperaturę. Widżety pokazują prędkość w km/h bez opisu ruchu. Bieg jest na znaczniku auta, a ikona osoby pojawia się tylko po wykryciu obecności.

Każdy samochód i lokalizator ma encje prędkości GPS, rodzaju ruchu, bieżącej jazdy oraz jazdy w ostatnich 5 minutach. Ruch do 6 km/h włącznie uznajemy za pieszy, szybszy za jazdę. Po 2 minutach bez pomiaru bieżące wskazania są niedostępne. Po aktualizacji integracji uruchom ponownie Home Assistant Core. Krótkie odcinki GPS są uśredniane z uwzględnieniem czasu. Po wykryciu jazdy samochód na biegu D/R zachowuje status jazdy przy 0 km/h przez maksymalnie 60 sekund. Zmiana biegu kończy podtrzymanie.

W **Ustawieniach** ustawisz limit czasu żądań otwarcia i zamknięcia w pełnych minutach (domyślnie 15, minimum 1). Każde żądanie wygasa osobno, bez wysyłania przeciwnej komendy. Aktualizacje GPS i restart dodatku nie zerują licznika. Zmiana limitu obejmuje też aktywne żądania.

### Karty urządzenia i miejsca od 0.6.0

Zaktualizuj integrację w ustawieniach dodatku, zrestartuj Home Assistant Core i odśwież dashboard. W **Ustawieniach → Dashboard** znajdziesz przykłady i gotowy YAML dla swoich urządzeń i miejsc. Bieżące dane zobaczysz w **Urządzeniach** i **Miejscach**.

![Przykład kart urządzenia i miejsca](screenshots/widgets-pl.png)

Karta urządzenia pokazuje odległość od każdego przypisanego miejsca. Opcjonalne pole `zone` ogranicza widok do jednego miejsca. Karta miejsca pokazuje wszystkie przypisane urządzenia. Kierunek wynika ze zmiany odległości między pomiarami GPS. Kolorowe odcinki odpowiadają strefom, a ich szerokość jest umowna.

Cel nawigacji z odczytem GPS otrzymuje nazwę najbliższego przypisanego miejsca w granicach ustawionej tolerancji. Pozostałe cele mają opis „Inny cel”. Brak odczytu obecności lub biegu oznacza kreska. Karty wymagają uprawnień odczytu wszystkich źródeł urządzenia.

### Rejestr urządzeń i encji od 0.4.0

1. Zaktualizuj i uruchom aplikację. Jeżeli w jej ustawieniach brakuje aktualnych plików integracji, wybierz **Zainstaluj integrację i widżety**.
2. Uruchom ponownie Home Assistant Core. Dotychczasowy wpis `geo_trigger:` z configuration.yaml jest importowany automatycznie. Jeśli go nie masz, wybierz **Ustawienia → Urządzenia i usługi → Dodaj integrację → GeoTrigger**.
3. Otwórz **GeoTrigger** w integracjach. Każde podłączone auto lub lokalizator ma cztery sensory na miejsce. Każde miejsce ma trzy sensory wspólne.

Do pierwszego połączenia działają starsze stany REST. Potem encjami zarządza Core. Pozostaw integrację włączoną. Gdy aplikacja utraci połączenie, encje staną się niedostępne. Identyfikatory są zachowywane, o ile nie zajęła ich inna integracja. Uprawnienia do encji w HA działają niezależnie od ustawienia widżetów.

W zakładce **Instrukcja** wybierz miejsce i urządzenie, aby zobaczyć identyfikatory encji i przykładową automatyzację YAML dla tego miejsca.

Dodaj repozytorium przyciskiem u góry i uruchom GeoTrigger. W zakładce **Miejsca** utwórz Dom, kliknij mapę i ustaw trzy promienie. W **Urządzeniach** dodaj auto lub geolokalizator z encją pozycji (liczbowe atrybuty `latitude` i `longitude` lub para współrzędnych w `location` (Android) / `Location` (iOS), np. z czujnika Geocoded location). Zaznacz miejsca. Osobno dla każdego powiązania auta możesz włączyć P ↔ D/R i wymagać celu w podanej tolerancji przy wjeździe w „near”. Cel wymaga tych samych atrybutów GPS. Każda komenda auta wymaga skonfigurowanego czujnika obecności człowieka w stanie `on`. Utrata potwierdzenia anuluje oczekujące żądania. Geolokalizatory działają niezależnie.

**Migracja do 0.3.0** wymaga zmiany automatyzacji z czasu UTC na przejście z `"false"` do `"true"` jak w YAML powyżej. Do jednej bramy użyj wspólnych sensorów `sensor.place_dom_open_request` i `sensor.place_dom_close_request`. Możesz też wybrać `sensor.place_dom_command` ze stanami `open`, `close`, `idle`. Sensory indywidualne, np. `sensor.car_tesla_place_dom_open_request`, pokazują żądania danego auta. Dotychczasowe miejsca o tej samej nazwie, środku i promieniach są scalane. Różne geometrie otrzymują numerowane nazwy. Sprawdź wtedy identyfikatory encji.

- Sterowanie biegami wymaga czujnika obecności w stanie `on`. Zmiana P → D/R wewnątrz podtrzymuje otwarcie do wyjazdu z „inside”, przełączenia na P lub utraty obecności. P utrzymuje zamknięcie podczas parkowania w „inside” do zmiany biegu lub utraty obecności.
- Jeśli w trakcie dojazdu auto wyjedzie poza „horizon”, żądanie zamknięcia pozostanie aktywne do powrotu w zasięg. Wyjście z auta w „near” lub „horizon” (czujnik `off`) tylko kończy żądanie otwarcia, bez żądania zamknięcia. Brak danych o obecności nie wywołuje zamknięcia.
- Wjazd do „near” podtrzymuje otwarcie także przy powrocie do „horizon”. Wjazd do „inside” wygasza żądanie otwarcia i anuluje oczekujące zamknięcie po wyjeździe tego auta. W tej strefie tylko zmiana biegu może wywołać otwarcie. D/R → P w „near” podczas dojazdu zamyka bramę bez odryglowania drzwi. Lokalizatory zwalniają otwarcie już w „inside”. Bezpośredni skok GPS do „inside” nie wyzwala otwarcia.
- Wyjazd z „inside” podtrzymuje zamknięcie w pierścieniu „near”. Przeskoczenie całego pierścienia wygasza żądanie.
- Gdy A wyjeżdża, a B nadal wymaga otwarcia, zamknięcie A pozostaje wyłączone. Wyjazd B może aktywować zamknięcie. Zablokowane żądanie nie jest odtwarzane. **Zwolnij** wygasza żądanie ręcznie. Utrata GPS wygasza żądanie danego urządzenia.
- Od wersji 0.8.4 lokalizator musi odświeżać pozycję częściej niż co 45 s, a auto częściej niż co 90 s. GeoTrigger używa czasu aktualizacji pozycji w HA, a w razie braku znacznika czasu używa chwili odbioru. Zgłoszony błąd GPS nie może przekraczać 50 m ani promienia najmniejszej strefy. Bez informacji o błędzie działa kontrola czasu. Po przerwie lokalizator potrzebuje dwóch kolejnych odstępów poniżej 45 s. Pominięte żądania nie są odtwarzane. Wyjątkiem jest świadoma zmiana P → D/R po postoju w ostatnio potwierdzonej strefie domowej z obecnością człowieka. Po ponownym połączeniu aplikacja weryfikuje zapisane żądania na podstawie aktualnej pozycji.
- Stan bramy i zabezpieczenia fizyczne obsługuje system odbiorczy.

Dla każdego miejsca auta i geolokalizatora powstają dodatkowe sensory. Przykładowo `sensor.car_tesla_place_dom_proximity_zone` zwraca `inside`, `near`, `horizon` lub `outside`. Brak GPS oznacza niedostępność. Promień horyzontu musi przekraczać „near”. Domyślnie wynosi 1000 m lub trzykrotność „near” zależnie od tego, która wartość jest większa. Sam wjazd w horyzont nie otwiera bramy. Sensor `sensor.car_tesla_place_dom_proximity_trend` porównuje odległość od miejsca w dwóch kolejnych pomiarach GPS. Spadek o co najmniej 5 m oznacza `approaching`, wzrost o co najmniej 5 m `departing`, mniejsza zmiana `stable`, a brak pary pomiarów `unknown`.

Dziennik tras domyślnie pokazuje ostatnie 60 minut. Otwiera mapę z osią czasu i znacznikami komend. **Dzisiaj** i **Wczoraj** obejmują cały wybrany dzień od 00:00 do 23:59 czasu lokalnego. Przyciski − i + przesuwają datę o dzień. Jeśli po zmianie zakres byłby krótszy niż godzina, drugie pole dostosuje się automatycznie. **Ukryj duplikaty** zostawia na liście i osi czasu mapy najnowszy z kolejnych identycznych odczytów. **Ostatnia trasa** przeszukuje wszystkie zachowane wpisy urządzenia dla wybranego miejsca od wjazdu w horyzont do pierwszego pomiaru poza nim. Jeśli nie ma wyjazdu, pokazuje trasę do ostatniego zapisu. Wybierz miejsce i zakres lokalnego czasu z uwzględnieniem obu skrajnych minut. Przełączanie mapy i listy zachowuje filtry. Domyślnie widać punkty w granicach horyzontu. Odświeżysz dane przyciskiem ↻. Po aktualizacji aplikacja przenosi dotychczasowe wpisy do SQLite. W ustawieniach sprawdzisz rozmiar bazy i zmienisz okres przechowywania danych (domyślnie 30 dni dla GPS i 90 dni dla żądań). Po upływie okresu GPS z zachowanych żądań znikają współrzędne i ślady. Aplikacja usuwa przeterminowane dane przy starcie, co godzinę i po zapisie ustawień. Pomija identyczne odczyty podczas postoju przez maksymalnie 15 minut od poprzedniego zapisu. Na mapie i liście wyświetla do 1000 wpisów na stronę. GPS pokazuje do 60 punktów z ostatnich 15 minut. OpenStreetMap otrzymuje adres IP i obszar mapy. Ustawienia zawierają język, kopię JSON bez historii i przywracanie przez przeciągnięcie pliku. Opcjonalne karty wymagają dodania modułu JS podanego wyżej. Zwykły użytkownik musi mieć odczyt wszystkich źródeł urządzenia. Tryb administratora blokuje obie karty dla pozostałych osób.

## Deutsch

Nach dem Parken in der Nahzone meldet GeoTrigger eine erneute Ankunft, wenn nach P → D/R eine Person erkannt ist und GPS die Annäherung bestätigt.
Unter **Geräte** stehen Minimum, Mittelwert, Maximum und Anzahl der Standortintervalle pro Quelle.

Drehende Räder zeigen Fahrt an, Wärmewellen eine Fahrt in den letzten 5 Minuten. Die Karten zeigen nur die Geschwindigkeit in km/h. Gang und Personensymbol stehen am Auto; das Symbol erscheint nur bei erkannter Anwesenheit.

Jedes Auto und jeder Tracker meldet GPS-Geschwindigkeit, Bewegungsart, aktuelle Fahrt und Fahrten in den letzten 5 Minuten. Bis 6 km/h gilt Bewegung als Gehen, darüber als Fahren. Nach dem Integrationsupdate Home Assistant Core neu starten. Kurze GPS-Abschnitte werden zeitlich gewichtet. Nach erkannter Fahrt bleibt der Fahrstatus bei 0 km/h in D/R bis zu 60 Sekunden aktiv. Ein Gangwechsel beendet diese Zeit.

Unter Einstellungen → Dashboard stehen YAML-Beispiele für Geräte und Orte. Die Karten zeigen Entfernung, Richtung, Ziel, Belegung und Gang. Nach dem Update der Integration Home Assistant Core neu starten.

In den Einstellungen gilt für Öffnen und Schließen ein Zeitlimit in ganzen Minuten (Standard 15, mindestens 1). Jede Anforderung endet einzeln ohne Gegenbefehl.

Integration in der App installieren und Core neu starten. Ohne YAML GeoTrigger unter Geräte & Dienste hinzufügen.

Füge das Repository oben hinzu und installiere und starte GeoTrigger. Wähle Auto oder GPS-Tracker, eine Position mit den Attributen `latitude` und `longitude` oder `location` (Android) / `Location` (iOS) und einen benannten Ort. Klicke auf die Karte und speichere drei Radien in Metern. Eintritt in „near“ fordert Öffnen an, Austritt aus „inside“ Schließen. Beim Auto sind Anwesenheit (on), Zieltoleranz bei Ankunft und P ↔ D/R im Innenkreis optional. Orte separat erstellen und Geräte zuordnen. Öffnen hat Vorrang. Den gemeinsamen Sensor von "false" auf "true" auslösen. Siehe YAML oben. Das Fahrtenbuch zeigt die Route. Einstellungen bieten Sprache, JSON-Sicherung und Karten. Für Karten geo_trigger: eintragen, Core neu starten und das JS-Modul registrieren.

## Español

Tras aparcar en la zona cercana, GeoTrigger notifica una llegada al reanudar la marcha si hay ocupación confirmada y el GPS confirma el acercamiento.
En **Dispositivos** se comparan el mínimo, la media, el máximo y el número de intervalos de actualización por fuente.

Las ruedas giran al circular. Las ondas de calor indican conducción en los últimos 5 minutos. Las tarjetas muestran la velocidad en km/h. La marcha y el icono de ocupación aparecen en el coche; el icono solo se muestra si se detecta presencia.

Cada coche y localizador indica velocidad GPS, tipo de movimiento, circulación actual y durante los últimos 5 minutos. Hasta 6 km/h se considera marcha a pie y por encima se considera conducción. Reinicia Home Assistant Core tras actualizar la integración. Los tramos GPS cortos se ponderan por tiempo. Tras detectar la marcha, el coche en D/R conserva el estado de conducción a 0 km/h hasta 60 segundos o hasta cambiar de marcha.

En Ajustes → Dashboard hay ejemplos YAML para dispositivos y lugares. Las tarjetas muestran distancia, dirección, destino, ocupación y marcha. Reinicia Home Assistant Core tras actualizar la integración.

En Ajustes, el límite de apertura y cierre se indica en minutos enteros (15 por defecto, mínimo 1). Cada solicitud caduca por separado sin enviar la orden contraria.

Instala la integración en la aplicación y reinicia Core. Sin YAML, añade GeoTrigger en Dispositivos y servicios.

Añade el repositorio, instala e inicia GeoTrigger. Elige coche o localizador, posición con atributos `latitude` y `longitude` o `location` (Android) / `Location` (iOS) y un lugar con nombre. Pulsa el mapa y guarda tres radios en metros. Entrar en «near» solicita abrir y salir de «inside» solicita cerrar. El coche admite presencia (on), tolerancia del destino al llegar y P ↔ D/R dentro. Crea lugares y vincula dispositivos. Abrir tiene prioridad. Usa el cambio de "false" a "true" del sensor compartido. Consulta el YAML anterior. Trayectos muestra la ruta. En Ajustes encontrarás idioma, copia JSON y tarjetas. Para las tarjetas añade geo_trigger: a la configuración, reinicia Core y registra el módulo JS.

## Français

Après un stationnement dans la zone proche, GeoTrigger signale une arrivée à la reprise de la conduite si la présence est confirmée et si le GPS confirme l’approche.
Dans **Appareils**, comparez le minimum, la moyenne, le maximum et le nombre d’intervalles par source.

Les roues tournent en roulant. Les vagues de chaleur signalent une conduite dans les 5 dernières minutes. Les cartes affichent la vitesse en km/h. Le rapport engagé et l’icône de présence figurent sur la voiture ; l’icône apparaît uniquement si une présence est détectée.

Chaque voiture et traceur indique la vitesse GPS, le type de mouvement, la conduite actuelle et celle des 5 dernières minutes. Jusqu’à 6 km/h le mouvement correspond à la marche, au-delà à la conduite. Redémarrez Home Assistant Core après la mise à jour de l’intégration. Les courts segments GPS sont pondérés par leur durée. Après détection de la conduite, le véhicule en D/R conserve cet état à 0 km/h pendant 60 secondes au maximum ou jusqu’au changement de rapport.

Les réglages du Dashboard proposent des exemples YAML par appareil et par lieu. Les cartes indiquent distance, direction, destination, présence et rapport. Redémarrez Home Assistant Core après la mise à jour de l’intégration.

Dans les paramètres, réglez le délai en minutes entières (15 par défaut, minimum 1). Chaque demande d’ouverture ou de fermeture expire séparément sans commande inverse.

Installez l’intégration dans l’application et redémarrez Core. Sans YAML, ajoutez GeoTrigger dans Appareils et services.

Ajoutez le dépôt, installez et démarrez GeoTrigger. Choisissez voiture ou balise, une position avec les attributs `latitude` et `longitude` ou `location` (Android) / `Location` (iOS) et un lieu nommé. Cliquez sur la carte et enregistrez les trois rayons en mètres. Entrer dans « near » demande l’ouverture, sortir de « inside » demande la fermeture. La voiture accepte la présence (on), la tolérance de destination à l’arrivée et P ↔ D/R à l’intérieur. Créez des lieux et associez les appareils. L’ouverture est prioritaire. Utilisez le passage de "false" à "true" du capteur partagé. Voir le YAML ci-dessus. Trajets affiche le parcours. Réglages propose langue, sauvegarde JSON et cartes. Pour les cartes, ajoutez geo_trigger: à la configuration, redémarrez Core et enregistrez le module JS.

## Italiano

Dopo una sosta nella zona vicina, GeoTrigger segnala un arrivo alla ripartenza se la presenza è confermata e il GPS conferma l’avvicinamento.
In **Dispositivi** si confrontano minimo, media, massimo e numero di intervalli per sorgente.

Le ruote girano durante la guida. Le onde di calore indicano la guida negli ultimi 5 minuti. Le schede mostrano la velocità in km/h. La marcia e l’icona di presenza sono sull’auto; l’icona appare solo se viene rilevata una persona.

Ogni auto e localizzatore indica velocità GPS, tipo di movimento, guida attuale e negli ultimi 5 minuti. Fino a 6 km/h il movimento è considerato camminata, oltre tale soglia è considerato guida. Riavvia Home Assistant Core dopo aver aggiornato l’integrazione. I brevi tratti GPS sono ponderati per durata. Dopo il rilevamento della guida, in D/R lo stato di guida a 0 km/h resta attivo per un massimo di 60 secondi o fino al cambio di marcia.

In Impostazioni → Dashboard trovi esempi YAML per dispositivo e luogo. Le schede mostrano distanza, direzione, destinazione, presenza e marcia. Riavvia Home Assistant Core dopo aver aggiornato l’integrazione.

Nelle impostazioni, il limite per apertura e chiusura è in minuti interi (15 di default, minimo 1). Ogni richiesta scade separatamente senza inviare il comando opposto.

Installa l’integrazione nell’app e riavvia Core. Senza YAML aggiungi GeoTrigger in Dispositivi e servizi.

Aggiungi il repository, installa e avvia GeoTrigger. Scegli auto o localizzatore, posizione con attributi `latitude` e `longitude` o `location` (Android) / `Location` (iOS) e un luogo con nome. Clicca sulla mappa e salva i tre raggi in metri. Entrare in «near» richiede apertura, uscire da «inside» richiede chiusura. Per l’auto sono opzionali presenza (on), tolleranza della destinazione all’arrivo e P ↔ D/R all’interno. Crea luoghi e associa i dispositivi. L’apertura ha priorità. Usa il passaggio da "false" a "true" del sensore condiviso. Vedi YAML sopra. Percorsi mostra il tragitto. Impostazioni offre lingua, backup JSON e schede. Per le schede aggiungi geo_trigger: alla configurazione, riavvia Core e registra il modulo JS.

## Português

Após estacionar na zona próxima, o GeoTrigger sinaliza uma chegada ao retomar a marcha se houver ocupação confirmada e o GPS confirmar a aproximação.
Em **Dispositivos**, compare o mínimo, a média, o máximo e a quantidade de intervalos por fonte.

As rodas giram durante a condução. As ondas de calor indicam condução nos últimos 5 minutos. Os cartões mostram a velocidade em km/h. A mudança engrenada e o ícone de presença aparecem no carro; o ícone só aparece se for detetada uma pessoa.

Cada automóvel e localizador indica a velocidade GPS, o tipo de movimento e a condução atual e nos últimos 5 minutos. Até 6 km/h considera-se caminhada e acima disso condução. Reinicie o Home Assistant Core após atualizar a integração. Os trechos curtos de GPS são ponderados pela duração. Após a deteção da condução, em D/R o estado de condução a 0 km/h mantém-se até 60 segundos ou até à mudança de marcha.

Em Definições → Dashboard há exemplos YAML por dispositivo e local. Os cartões mostram distância, direção, destino, presença e mudança. Reinicie o Home Assistant Core após atualizar a integração.

Nas definições, o limite para abertura e fecho é em minutos inteiros (15 por padrão, mínimo 1). Cada pedido expira separadamente sem enviar o comando contrário.

Instale a integração na aplicação e reinicie o Core. Sem YAML, adicione GeoTrigger em Dispositivos e serviços.

Adicione o repositório, instale e inicie o GeoTrigger. Escolha carro ou localizador, posição com atributos `latitude` e `longitude` ou `location` (Android) / `Location` (iOS) e um local com nome. Clique no mapa e guarde os dois raios em metros. Entrar em «near» pede abertura, sair de «inside» pede fecho. No carro pode usar presença (on), tolerância do destino à chegada e P ↔ D/R no interior. Crie locais e associe dispositivos. A abertura tem prioridade. Use a mudança de "false" para "true" do sensor partilhado. Veja o YAML acima. Percursos mostra o trajeto. Definições inclui idioma, cópia JSON e cartões. Para os cartões adicione geo_trigger: à configuração, reinicie o Core e registe o módulo JS.
