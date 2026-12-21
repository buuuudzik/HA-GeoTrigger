import { languages } from "./locale.js";
import { linked, prefix, slug } from "./rules.mjs";

const texts = {
  missed: "Leaving the car only clears the arrival request. Passing beyond horizon with an active arrival requests closing. Open takes priority.|Wyjście z auta tylko kończy żądanie otwarcia. Wyjazd poza horizon z aktywnym żądaniem dojazdu wywołuje zamknięcie. Otwarcie ma pierwszeństwo.|Aussteigen beendet nur die Öffnungsanforderung. Wer bei aktiver Anfahrt horizon verlässt, fordert das Schließen an. Öffnen hat Vorrang.|Bajar del coche solo cancela la solicitud de apertura. Salir de horizon con la solicitud de llegada activa pide el cierre. Abrir tiene prioridad.|Sortir du véhicule annule seulement la demande d’ouverture. Quitter horizon pendant une approche active déclenche une demande de fermeture. L’ouverture reste prioritaire.|Scendere dall’auto annulla solo la richiesta di apertura. Uscire da horizon con la richiesta di arrivo attiva richiede la chiusura. L’apertura ha priorità.|Sair do carro apenas cancela o pedido de abertura. Sair de horizon com o pedido de chegada ativo solicita o fecho. A abertura tem prioridade.",
  gps: "Entering the inner zone ends the approach request. Only gear changes can request opening there.|Wjazd do najmniejszej strefy kończy żądanie otwarcia z dojazdu. W tej strefie tylko zmiana biegu może wywołać otwarcie.|Beim Eintritt in die innerste Zone endet die Anfahrtsanforderung. Dort kann nur ein Gangwechsel das Öffnen auslösen.|Al entrar en la zona interior termina la solicitud de aproximación. Allí solo un cambio de marcha puede solicitar la apertura.|L’entrée dans la zone intérieure met fin à la demande d’approche. Seul un changement de rapport peut y déclencher l’ouverture.|L’ingresso nella zona interna termina la richiesta di avvicinamento. Solo un cambio di marcia può richiedere l’apertura in questa zona.|A entrada na zona interior encerra o pedido de aproximação. Só uma mudança de marcha pode solicitar a abertura nessa zona.",
  filters:
    "The hour covers 60 minutes and today starts at local midnight. Horizon hides distant points. Requests keeps command events, including blocked requests and releases.|Ostatnia godzina obejmuje 60 minut, a Dzisiaj liczy się od lokalnej północy. Filtr Horyzont ukrywa dalsze punkty. Żądania pokazują też blokady i wygaśnięcia.|60 Minuten oder ab lokaler Mitternacht. Horizont verbirgt entfernte Punkte. Anfragen zeigt auch Sperren und Freigaben.|60 minutos o desde medianoche local. Horizonte oculta puntos lejanos. Solicitudes incluye bloqueos y liberaciones.|60 minutes ou depuis minuit local. Horizon masque les points éloignés. Demandes inclut blocages et annulations.|60 minuti o da mezzanotte locale. Orizzonte nasconde punti lontani. Richieste include blocchi e revoche.|60 minutos ou desde a meia-noite local. Horizonte oculta pontos distantes. Pedidos inclui bloqueios e cancelamentos.",
  cards:
    "Cards are read-only. Users need access to all sources for the device. Admin-only mode hides both cards from other users.|Karty służą do podglądu. Użytkownik musi mieć dostęp do wszystkich encji źródłowych urządzenia. Tryb administratora ukrywa obie karty przed pozostałymi użytkownikami.|Nur Anzeige. Alle Quellen müssen lesbar sein. Im Adminmodus sehen nur Admins beide Karten.|Solo lectura. Se requiere acceso a todas las fuentes. El modo administrador oculta ambas tarjetas a otros usuarios.|Lecture seule. Accès requis à toutes les sources. Le mode administrateur masque les deux cartes aux autres utilisateurs.|Sola lettura. Serve accesso a tutte le fonti. La modalità amministratore nasconde entrambe le schede agli altri utenti.|Só leitura. É necessário acesso a todas as fontes. O modo administrador oculta os dois cartões aos outros utilizadores.",

  help: "Guide|Instrukcja|Anleitung|Guía|Guide|Guida|Guia",
  start:
    "Create a place on the map, then select it in each device editor. Renaming changes entity IDs.|Utwórz miejsce na mapie, a następnie zaznacz je w edytorze każdego urządzenia. Zmiana nazwy zmienia identyfikatory encji.|Ort auf der Karte erstellen und bei jedem Gerät auswählen. Umbenennen ändert die IDs.|Crea un lugar en el mapa y selecciónalo en cada dispositivo. Renombrar cambia los ID.|Créez un lieu sur la carte et cochez-le pour chaque appareil. Renommer modifie les identifiants.|Crea un luogo sulla mappa e selezionalo per ogni dispositivo. I nomi determinano gli ID.|Crie um local no mapa e selecione-o em cada dispositivo. Mudar o nome altera os ID.",
  speedEntity: "Use a speed sensor, not the GeoTrigger output. GPS takes over after 2 min without updates or invalid readings.|Wybierz czujnik prędkości spoza GeoTrigger. Przy błędnym odczycie lub po 2 min bez aktualizacji użyjemy GPS. Bez jednostki przyjmujemy km/h.|Externen Geschwindigkeitssensor wählen. Bei ungültigen Werten oder nach 2 Minuten ohne Daten wird GPS verwendet.|Usa un sensor de velocidad externo. GPS sustituye los valores no válidos o sin actualizar durante 2 min.|Choisissez un capteur de vitesse externe. Retour au GPS si la valeur est invalide ou sans mise à jour depuis 2 min.|Usa un sensore di velocità esterno. GPS in caso di dati non validi o non aggiornati da 2 min.|Use um sensor de velocidade externo. GPS se a leitura for inválida ou não houver atualização por 2 min.",
  position:
    "Use numeric latitude and longitude attributes. The first fix sets a baseline. Update more often than every 45 s (car: 90 s). GPS error must not exceed 50 m or the inside radius.|Wybierz encję z liczbowymi atrybutami latitude i longitude. Pierwszy odczyt ustala położenie bez wysyłania żądania. Odczyty muszą napływać częściej niż co 45 s (auto co 90 s). Błąd GPS nie może przekraczać 50 m ani promienia najmniejszej strefy. Po przerwie lokalizator wymaga dwóch krótszych odstępów.|Numerische Attribute latitude und longitude. Der erste Wert dient als Referenz. Intervall unter 45 s (🚘 90 s). GPS-Fehler höchstens 50 m und höchstens Innenradius.|Usa atributos numéricos latitude y longitude. La primera lectura sirve de referencia. Intervalo inferior a 45 s (🚘 90 s). Error GPS máximo de 50 m o el radio interior si es menor.|Attributs numériques latitude et longitude. La première mesure sert de référence. Intervalle inférieur à 45 s (🚘 90 s). Erreur GPS limitée à 50 m ou au rayon intérieur si inférieur.|Attributi numerici latitude e longitude. La prima lettura è il riferimento. Intervallo inferiore a 45 s (🚘 90 s). Errore GPS massimo 50 m o il raggio interno se minore.|Atributos numéricos latitude e longitude. A primeira leitura serve de referência. Intervalo inferior a 45 s (🚘 90 s). Erro GPS máximo de 50 m ou o raio interno se menor.",
  destination:
    "Destination GPS. When required, it must be within tolerance of the centre at entry into near. P ↔ D/R is independent.|GPS celu z atrybutami latitude i longitude. Jeśli włączysz wymóg celu, przy wjeździe do near cel musi być w podanej odległości od środka miejsca. Nie dotyczy P ↔ D/R.|Ziel-GPS muss bei aktivierter Prüfung beim Eintritt in near innerhalb der Toleranz zum Zentrum liegen. P ↔ D/R ist unabhängig.|Si se exige, el destino GPS debe estar dentro de la tolerancia al centro al entrar en near. P ↔ D/R es independiente.|Si exigée, la destination GPS doit respecter la tolérance autour du centre à l’entrée dans near. P ↔ D/R reste indépendant.|Se richiesta, la meta GPS deve rientrare nella tolleranza dal centro entrando in near. P ↔ D/R è indipendente.|Se exigido, o destino GPS deve respeitar a tolerância ao centro ao entrar em near. P ↔ D/R é independente.",
  presence:
    "All car requests require occupancy on. Loss cancels requests.|Każda komenda auta wymaga obecności człowieka (stan on). Brak potwierdzenia anuluje żądania.|Alle Fahrzeugbefehle erfordern Anwesenheit (on). Sonst werden sie aufgehoben.|Toda orden del coche exige presencia (on). Sin ella se cancela.|Toute commande du véhicule exige une présence (on). Sinon elle est annulée.|Ogni comando auto richiede presenza (on). In assenza viene annullato.|Cada comando do carro exige presença (on). Caso contrário é cancelado.",
  gear: "D/R opens and P closes only inside with the occupancy sensor on. Losing either condition clears gear requests.|D/R otwiera, a P zamyka tylko w inside i przy stanie on czujnika obecności. Utrata któregokolwiek warunku wygasza żądanie biegu.|D/R öffnet und P schließt nur in inside bei Anwesenheitssensor on.|D/R abre y P cierra solo en inside con el sensor de presencia en on.|D/R ouvre et P ferme uniquement dans inside avec le capteur de présence sur on.|D/R apre e P chiude solo in inside con il sensore di presenza su on.|D/R abre e P fecha apenas em inside com o sensor de presença em on.",
  zones:
    "Radii from the same centre in metres. Entering near requests open. Leaving inside into near requests close until leaving the ring. Horizon filters trips.|Promienie licz od tego samego środka w metrach. Wjazd z dalszej strefy do near żąda otwarcia. Wyjazd z inside do near żąda zamknięcia do chwili opuszczenia pierścienia. Horizon wyznacza granice trasy i sam nie otwiera bramy.|Radien in Metern ab Zentrum. Eintritt in near öffnet, Wechsel von inside zu near fordert Schließen bis zum Verlassen des Rings an. Horizon filtert Fahrten.|Radios en metros desde el centro. Entrar en near pide abrir. Pasar de inside a near pide cerrar hasta salir del anillo. Horizon filtra viajes.|Rayons en mètres depuis le centre. Entrer dans near demande l’ouverture. Passer de inside à near demande la fermeture jusqu’à la sortie de l’anneau. Horizon filtre les trajets.|Raggi in metri dal centro. Entrare in near richiede apertura. Da inside a near si richiede chiusura fino all’uscita dall’anello. Horizon filtra i percorsi.|Raios em metros desde o centro. Entrar em near pede abertura. De inside a near pede fecho até sair do anel. Horizon filtra percursos.",
  shared:
    "Use the shared pair for one gate. If A leaves while B requests open, A’s close is blocked. Release cancels a hold without replaying blocked requests.|Dla jednej bramy użyj wspólnej pary miejsca. Jeśli A wyjeżdża, a B nadal żąda otwarcia, zamknięcie A pozostaje false. Przycisk Zwolnij wygasza żądanie bez ponawiania zablokowanych komend.|Gemeinsames Paar je Tor nutzen. B hält offen und blockiert Schließen durch A. Freigeben holt keine Anfrage nach.|Usa el par compartido por puerta. Si B mantiene abierto, se bloquea el cierre de A. Liberar no repite solicitudes.|Utilisez la paire commune par portail. B maintient ouvert et bloque la fermeture de A. Libérer ne rejoue aucune demande.|Usa la coppia comune per cancello. B mantiene aperto e blocca la chiusura di A. Rilascia non ripete richieste.|Use o par comum por portão. B mantém aberto e bloqueia o fecho de A. Libertar não repete pedidos.",
  states:
    "true means requested, false means inactive. The command shows the combined decision, not the physical gate state.|true oznacza aktywne żądanie, false jego brak. command pokazuje wspólną decyzję. Rzeczywisty stan bramy sprawdzisz w jej własnej encji.|true bedeutet aktiv, false inaktiv. command zeigt die Entscheidung, nicht den Torzustand.|true indica solicitud activa y false inactiva. command indica la decisión, no la posición física.|true signifie actif, false inactif. command indique la décision, pas l’état physique.|true significa attivo, false inattivo. command indica la decisione, non lo stato fisico.|true indica ativo, false inativo. command mostra a decisão, não o estado físico.",
  trend:
    "Distance change between GPS readings. Under 5 m is stable. Two fixes are needed.|Trend porównuje odległość od środka w dwóch odczytach GPS. Zmiana poniżej 5 m oznacza stable. Bez pary odczytów zobaczysz unknown.|Abstandsänderung zwischen zwei GPS-Werten. Unter 5 m gilt als stabil.|Cambio de distancia entre dos lecturas GPS. Menos de 5 m es estable.|Variation de distance entre deux points GPS. Moins de 5 m signifie stable.|Differenza di distanza tra due letture GPS. Meno di 5 m è stabile.|Variação da distância entre duas leituras GPS. Menos de 5 m é estável.",
  history:
    "Last trip searches all saved data from horizon entry through the first outside fix. Select a marker or drag the timeline. Refresh with ↻. Play shows one command at a time and skips long waits. Overview restores all markers. Playback never sends commands.|Ostatnia trasa przeszukuje całą zapisaną historię od wjazdu w horizon do pierwszej pozycji poza nim. Bez wyjazdu pokazuje dane do ostatniego zapisu. Kliknij znacznik komendy lub przeciągnij suwak. Odśwież przyciskiem ↻. Odtwórz pokazuje po jednej komendzie i skraca długie przerwy. Przegląd przywraca wszystkie znaczniki. Odtwarzanie nie wysyła poleceń.|Letzte Fahrt durchsucht alle Daten vom Eintritt in horizon bis zum ersten Punkt außerhalb. Marker wählen oder Zeitregler ziehen. ↻ aktualisiert. Abspielen zeigt einzelne Befehle und verkürzt Pausen. Übersicht zeigt alle Markierungen. Es werden keine Befehle gesendet.|Último trayecto busca desde la entrada en horizon hasta el primer punto exterior. Selecciona un marcador o mueve la barra. ↻ actualiza. Reproducir muestra un comando a la vez y acorta las pausas. Vista general restaura los marcadores. No se envían comandos.|Dernier trajet cherche de l’entrée dans horizon au premier point extérieur. Sélectionnez un marqueur ou déplacez le curseur. ↻ actualise. Lire affiche les commandes une par une et réduit les pauses. Vue d’ensemble rétablit les repères. Aucune commande n’est envoyée.|Ultimo percorso cerca dall’ingresso in horizon al primo punto esterno. Scegli un indicatore o sposta il cursore. ↻ aggiorna. Riproduci mostra un comando alla volta e abbrevia le pause. Panoramica ripristina i marcatori. Nessun comando viene inviato.|Último percurso procura da entrada em horizon ao primeiro ponto exterior. Selecione um marcador ou mova a barra. ↻ atualiza. Reproduzir mostra um comando de cada vez e encurta as pausas. Visão geral repõe os marcadores. Nenhum comando é enviado.",
  test: "Test in the HA logbook. Trigger only from false to true.|Przykład zapisuje zdarzenie w dzienniku HA. Ustaw wyzwalanie tylko z false na true, żeby wygaśnięcie żądania nie uruchamiało automatyzacji.|Test im HA-Logbuch. Nur von false zu true auslösen.|Prueba en el registro HA. Activa solo de false a true.|Test dans le journal HA. Déclenchez seulement de false à true.|Test nel registro HA. Attiva solo da false a true.|Teste no registo HA. Ative apenas de false para true.",
  backup:
    "JSON includes settings, devices and places, excluding trip history. Restore replaces the configuration.|Kopia JSON zawiera ustawienia, urządzenia i miejsca bez historii tras. Przywracanie zastępuje bieżącą konfigurację.|JSON enthält Einstellungen, Geräte und Orte ohne Fahrten. Wiederherstellen ersetzt die Konfiguration.|JSON incluye ajustes, dispositivos y lugares sin viajes. Restaurar sustituye la configuración.|JSON contient réglages, appareils et lieux sans trajets. Restaurer remplace la configuration.|JSON contiene impostazioni, dispositivi e luoghi senza percorsi. Il ripristino sostituisce la configurazione.|JSON inclui definições, dispositivos e locais sem percursos. Restaurar substitui a configuração.",
};
export const hint = (lang, key) =>
  texts[key]?.split("|")[languages.indexOf(lang)] || "";
export function guide(main, config, lang, tr, esc) {
  const h = (k) => hint(lang, k);
  const examples = {
    speedEntity: "sensor.tesla_vehicle_speed",
    position: "device_tracker.tesla_location",
    destination: "device_tracker.tesla_route",
    gear: "sensor.tesla_shift_state",
    presence: "binary_sensor.tesla_user_present",
  };
  const places = config.places.length ? config.places : [{ name: "Dom" }];
  main.innerHTML = `<h2>ⓘ ${h("help")}</h2><article><h3>1 · ${tr("places")} → ${tr("devices")}</h3>
 <p>${h("start")}</p><code>inside &lt; near &lt; horizon</code><p>${h("zones")}</p><p>${h("gps")}</p><p>${h("missed")}</p>
 <div class="grid">${Object.entries(examples)
   .map(
     ([k, v]) =>
       `<section class="line"><strong>${tr(k)}</strong><code>${v}</code>${h(k)}</section>`,
   )
   .join("")}</div></article>
 <article><h3>2 · ${tr("requests")}</h3><div class="grid"><label>${tr("place")}<select id="guidePlace">${places.map((p) => "<option>" + esc(p.name) + "</option>").join("")}</select></label><label>${tr("devices")}<select id="guideDevice"></select></label></div><div id="examples"></div></article>
 <article><h3>3 · ${tr("logs")}</h3>${h("filters")} ${h("history")}</article><article><h3>4 · ${tr("backup")}</h3>${h("backup")}<h3>Dashboard</h3>${h("cards")}</article>`;
  const select = main.querySelector("#guidePlace"),
    device = main.querySelector("#guideDevice");
  function update() {
    const p = places[select.selectedIndex];
    const devices = config.devices.filter((d) =>
      linked(config, d).some((x) => slug(x.name) === slug(p.name)),
    );
    device.innerHTML =
      devices.map((d) => "<option>" + esc(d.name) + "</option>").join("") ||
      "<option>Demo · Tesla</option>";
    device.onchange = () => {
      const d = devices[device.selectedIndex] || { type: "car", name: "Tesla" };
      const shared = "sensor.place_" + slug(p.name),
        individual = "sensor." + prefix(d, p);
      const pair = (base) =>
        ["open", "close"]
          .map(
            (k) =>
              "<code>" + base + "_" + k + "_request · " + tr(k) + "</code>",
          )
          .join("");
      main.querySelector("#examples").innerHTML =
        `<h3>${esc(p.name)} ${config.places.length ? "" : "· Demo"}</h3>
 ${pair(shared)}<code>${shared}_command · open / close / idle</code><p>${h("states")} ${h("shared")}</p>
 <h3>${esc(device.value)} · ${esc(p.name)}</h3>${pair(individual)}
 <code>${individual}_proximity_zone</code><p>${["inside", "near", "horizon", "outside"].map((k) => k + " — " + tr(k)).join(" · ")}</p>
 <code>${individual}_proximity_trend</code><p>${["approaching", "departing", "stable", "unknown"].map((k) => k + " — " + tr(k === "unknown" ? "noTrend" : k)).join(" · ")}</p><p>${h("trend")}</p>
 <details><summary>Home Assistant · YAML</summary><p>${h("test")}</p><pre>alias: GeoTrigger demo
triggers:
  - trigger: state
    entity_id:
      - ${shared}_open_request
      - ${shared}_close_request
    from: "false"
    to: "true"
actions:
  - action: logbook.log
    data:
      name: GeoTrigger
      message: "{{ trigger.entity_id }}"</pre></details>`;
    };
    device.onchange();
  }
  select.onchange = update;
  update();
}
