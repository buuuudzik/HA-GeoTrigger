export const languages = [
  "en-US",
  "pl-PL",
  "de-DE",
  "es-ES",
  "fr-FR",
  "it-IT",
  "pt-PT",
];
export const resolveLanguage = (s) =>
  languages.find((l) => l.slice(0, 2) === s?.slice(0, 2)) || languages[0];
const words = {
  demoMotion: "Motion|Stan ruchu|Bewegung|Movimiento|Mouvement|Movimento|Movimento",
  demoTrend: "Direction|Kierunek|Richtung|Dirección|Direction|Direzione|Direção",
  demoSpeed: "Speed|Prędkość|Geschwindigkeit|Velocidad|Vitesse|Velocità|Velocidade",
  demoZone: "Zone|Strefa|Zone|Zona|Zone|Zona|Zona",
  demoDistance: "Distance|Odległość|Entfernung|Distancia|Distance|Distanza|Distância",
  demoStatus: "Card status|Stan karty|Kartenstatus|Estado de la tarjeta|État de la carte|Stato scheda|Estado do cartão",
  demoReset: "Reset demo|Resetuj demo|Demo zurücksetzen|Reiniciar demo|Réinitialiser la démo|Ripristina demo|Reiniciar demo",
  demoHint: "Preview only. Clear speed or distance to simulate missing data.|Zmiany dotyczą tylko podglądu. Wyczyść prędkość lub odległość, aby zasymulować brak danych.|Nur Vorschau. Geschwindigkeit oder Entfernung leeren, um fehlende Daten zu simulieren.|Solo vista previa. Borra la velocidad o distancia para simular datos ausentes.|Aperçu uniquement. Effacez la vitesse ou la distance pour simuler des données manquantes.|Solo anteprima. Cancella velocità o distanza per simulare dati mancanti.|Só pré-visualização. Apague a velocidade ou a distância para simular dados em falta.",
  iconSet: "Car icons|Ikony samochodu|Autosymbole|Iconos del coche|Icônes de voiture|Icone auto|Ícones do carro",
  classicCar: "Classic|Klasyczne|Klassisch|Clásico|Classique|Classico|Clássico",
  whiteCar: "White|Biała|Weiß|Blanco|Blanc|Bianco|Branco",
  icon_parked: "Parked|Postój|Geparkt|Aparcado|À l’arrêt|In sosta|Estacionado",
  icon_warm: "Up to 5 min after driving|Do 5 min po jeździe|Bis 5 Min. nach Fahrt|Hasta 5 min después|5 min après le trajet|Entro 5 min dal viaggio|Até 5 min depois",
  icon_rolling: "Driving|Jazda|Fahrt|En marcha|En route|In viaggio|Em movimento",
  iconEmpty: "No occupant|Bez osoby|Unbesetzt|Sin ocupante|Sans occupant|Vuota|Sem ocupante",
  iconUpload: "Upload|Wgraj|Hochladen|Subir|Importer|Carica|Enviar",
  iconRevert: "Revert|Przywróć|Zurück|Restaurar|Rétablir|Ripristina|Repor",
  iconError: "Invalid image|Nie można odczytać obrazu|Ungültiges Bild|Imagen no válida|Image invalide|Immagine non valida|Imagem inválida",
  iconHint: "Uploads override the set for one state only.|Własny obraz zastępuje ikonę z zestawu tylko w wybranym stanie.|Eigene Bilder ersetzen nur einen Zustand.|Cada imagen sustituye un solo estado.|Chaque image remplace un seul état.|Ogni immagine sostituisce un solo stato.|Cada imagem substitui apenas um estado.",
  cadenceDevice: "Device|Urządzenie|Gerät|Dispositivo|Appareil|Dispositivo|Dispositivo",
  positionCadence: "Location update intervals|Odstępy między aktualizacjami lokalizacji|Intervalle der Standortaktualisierung|Intervalos de actualización de ubicación|Intervalles de mise à jour de la position|Intervalli di aggiornamento della posizione|Intervalos de atualização da localização",
  positionCadenceHint: "Based on valid locations observed since the update. Gaps while disconnected from Home Assistant are excluded.|Na podstawie prawidłowych pozycji odebranych od aktualizacji dodatku. Przerwy w połączeniu z Home Assistantem nie są liczone.|Seit dem Update empfangene gültige Positionen. Verbindungsunterbrechungen zu Home Assistant zählen nicht.|Se basa en posiciones válidas recibidas desde la actualización. Se excluyen las desconexiones de Home Assistant.|Positions valides reçues depuis la mise à jour. Les coupures de connexion à Home Assistant sont exclues.|Posizioni valide ricevute dall’aggiornamento. Le disconnessioni da Home Assistant sono escluse.|Posições válidas recebidas desde a atualização. As desconexões do Home Assistant são excluídas.",
  cadenceMin: "Min.|Min.|Min.|Mín.|Min.|Min.|Mín.",
  cadenceAvg: "Average|Średnia|Mittelwert|Media|Moyenne|Media|Média",
  cadenceMax: "Max.|Maks.|Max.|Máx.|Max.|Max.|Máx.",
  cadenceCount: "Intervals|Liczba odstępów|Intervalle|Intervalos|Intervalles|Intervalli|Intervalos",
  play: "Play|Odtwórz|Abspielen|Reproducir|Lire|Riproduci|Reproduzir",
  pause: "Pause|Pauza|Pause|Pausa|Pause|Pausa|Pausa",
  overview: "Overview|Przegląd|Übersicht|Vista general|Vue d’ensemble|Panoramica|Visão geral",
  playbackRate: "Playback speed|Tempo odtwarzania|Wiedergabetempo|Velocidad de reproducción|Vitesse de lecture|Velocità di riproduzione|Velocidade de reprodução",
  routeTime: "Route time|Czas na trasie|Routenzeit|Hora de la ruta|Heure du trajet|Ora del percorso|Hora do percurso",
  far: "Far|Daleko|Fern|Lejos|Loin|Lontano|Longe",
  closeBy: "Near|Blisko|Nah|Cerca|Proche|Vicino|Perto",
  driving: "Driving|Jedzie|Fährt|En marcha|En route|In marcia|Em viagem",
  walking: "Walking pace|Tempo piesze|Schritttempo|A paso de peatón|Au pas|A passo d’uomo|A passo",
  stationary: "Stopped|Postój|Stillstand|Detenido|À l’arrêt|Fermo|Parado",
  noSpeed: "Speed unavailable|Brak danych o prędkości|Keine Geschwindigkeitsdaten|Velocidad no disponible|Vitesse indisponible|Velocità non disponibile|Velocidade indisponível",
  recentDrive: "Driving detected in the last 5 min|Wykryto jazdę w ostatnich 5 min|Fahrt in den letzten 5 Min. erkannt|Conducción en los últimos 5 min|Conduite détectée ces 5 dernières min|Guida rilevata negli ultimi 5 min|Condução nos últimos 5 min",
  noRecentDrive: "No driving detected in the last 5 min|Nie wykryto jazdy w ostatnich 5 min|Keine Fahrt in den letzten 5 Min. erkannt|Sin conducción en los últimos 5 min|Aucune conduite détectée ces 5 dernières min|Nessuna guida rilevata negli ultimi 5 min|Sem condução nos últimos 5 min",
  occupied: "Occupied|Ktoś w aucie|Besetzt|Ocupado|Occupé|Occupata|Ocupado",
  vacant: "Empty|Puste auto|Leer|Vacío|Vide|Vuota|Vazio",
  elsewhere: "Other destination|Inny cel|Anderes Ziel|Otro destino|Autre destination|Altra destinazione|Outro destino",
  noDestination: "No destination|Brak celu|Kein Ziel|Sin destino|Aucune destination|Nessuna destinazione|Sem destino",
  inactive: "No route|Brak trasy|Keine Route|Sin ruta|Aucun trajet|Nessun percorso|Sem rota",
  unconfigured: "Not configured|Nie skonfigurowano|Nicht konfiguriert|Sin configurar|Non configuré|Non configurato|Não configurado",
  deviceCard: "Device card|Karta urządzenia|Gerätekarte|Tarjeta de dispositivo|Carte de l’appareil|Scheda dispositivo|Cartão de dispositivo",
  placeCard: "Place card|Karta miejsca|Ortskarte|Tarjeta de lugar|Carte du lieu|Scheda luogo|Cartão do local",
  noGPS: "No GPS fix|Brak pozycji GPS|Kein GPS-Signal|Sin posición GPS|Position GPS inconnue|Posizione GPS assente|Sem posição GPS",
  selectPlace: "Link a place first|Najpierw przypisz miejsce|Zuerst Ort zuweisen|Asigna un lugar|Associez un lieu|Associa un luogo|Associe um local",
  gpsDays: "GPS history (days)|Historia GPS (dni)|GPS-Verlauf (Tage)|Historial GPS (días)|Historique GPS (jours)|Cronologia GPS (giorni)|Histórico GPS (dias)",
  requestDays: "Request history (days)|Historia żądań (dni)|Anfragen (Tage)|Solicitudes (días)|Demandes (jours)|Richieste (giorni)|Pedidos (dias)",
  markersOnly: "Over 10,000 fixes. Narrow the date range to see the route.|Ponad 10 000 odczytów. Zawęź zakres dat, aby zobaczyć linię trasy.|Über 10.000 Punkte. Zeitraum für die Route verkürzen.|Más de 10 000 puntos. Acorta el intervalo para ver la ruta.|Plus de 10 000 points. Réduisez la période pour voir le trajet.|Oltre 10.000 punti. Riduci il periodo per vedere il percorso.|Mais de 10 000 pontos. Reduza o intervalo para ver o percurso.",
  historySize: "SQLite database size|Rozmiar bazy SQLite|Größe der SQLite-Datenbank|Tamaño de la base SQLite|Taille de la base SQLite|Dimensione database SQLite|Tamanho da base SQLite",
  retentionHint: "Older requests lose GPS data after the GPS retention period.|Po upływie okresu przechowywania GPS z żądań usuwane są również współrzędne i ślad trasy.|Nach der GPS-Frist werden GPS-Daten auch aus Anfragen entfernt.|Al vencer el plazo GPS se eliminan también los datos GPS de las solicitudes.|À expiration du délai GPS, les données GPS des demandes sont aussi supprimées.|Alla scadenza del periodo GPS vengono eliminati anche i dati GPS delle richieste.|No fim do prazo GPS, os dados GPS dos pedidos também são apagados.",
  shorterRetention: "Shortening retention permanently deletes older data. Continue?|Skrócenie okresu przechowywania trwale usunie starsze dane. Kontynuować?|Eine kürzere Aufbewahrung löscht ältere Daten dauerhaft. Fortfahren?|Reducir el plazo borra los datos antiguos para siempre. ¿Continuar?|Réduire la durée supprime définitivement les anciennes données. Continuer ?|Ridurre il periodo elimina definitivamente i dati più vecchi. Continuare?|Reduzir o prazo elimina permanentemente os dados antigos. Continuar?",
  newer: "Newer|Nowsze|Neuere|Más recientes|Plus récents|Più recenti|Mais recentes",
  older: "Older|Starsze|Ältere|Más antiguos|Plus anciens|Meno recenti|Mais antigos",
  hour: "Last hour|Ostatnia godzina|Letzte Stunde|Última hora|Dernière heure|Ultima ora|Última hora",
  unique: "Hide duplicates|Ukryj duplikaty|Duplikate ausblenden|Ocultar duplicados|Masquer les doublons|Nascondi duplicati|Ocultar duplicados",
  yesterday: "Yesterday|Wczoraj|Gestern|Ayer|Hier|Ieri|Ontem",
  previousDay: "Previous day|Poprzedni dzień|Vorheriger Tag|Día anterior|Jour précédent|Giorno precedente|Dia anterior",
  nextDay: "Next day|Następny dzień|Nächster Tag|Día siguiente|Jour suivant|Giorno successivo|Dia seguinte",
  today: "Today|Dzisiaj|Heute|Hoy|Aujourd’hui|Oggi|Hoje",
  visit:
    "Last trip|Ostatnia trasa|Letzte Fahrt|Último trayecto|Dernier trajet|Ultimo percorso|Último percurso",
  ongoing:
    "No exit yet|Brak wyjazdu|Noch keine Ausfahrt|Sin salida|Pas encore de sortie|Nessuna uscita|Sem saída",
  partial:
    "Entry missing|Brak zapisu wjazdu|Einfahrt fehlt|Falta la entrada|Entrée manquante|Ingresso mancante|Entrada em falta",

  places: "Places|Miejsca|Orte|Lugares|Lieux|Luoghi|Locais",
  holders:
    "Held by|Podtrzymuje|Gehalten von|Mantiene|Maintenu par|Mantenuto da|Mantido por",
  released: "Release|Zwolnij|Freigeben|Liberar|Libérer|Rilascia|Libertar",
  requestTimeout: "Open and close request timeout (min)|Limit czasu żądań otwarcia i zamknięcia (min)|Zeitlimit für Öffnen und Schließen (Min.)|Tiempo límite de apertura y cierre (min)|Délai des demandes d’ouverture et de fermeture (min)|Durata massima delle richieste di apertura e chiusura (min)|Limite das solicitações de abertura e fecho (min)",
  timeout: "Request expired|Upłynął limit czasu żądania|Anforderung abgelaufen|Solicitud caducada|Demande expirée|Richiesta scaduta|Pedido expirado",
  compareRoutes: "Compare routes|Porównaj trasy|Routen vergleichen|Comparar rutas|Comparer les trajets|Confronta percorsi|Comparar rotas",
  precedence: "Priority|Pierwszeństwo|Vorrang|Prioridad|Priorité|Priorità|Prioridade",
  notQueued: "Skipped, not queued|Pominięto, bez kolejki|Übersprungen, nicht vorgemerkt|Omitida, sin cola|Ignorée, sans attente|Ignorato, senza coda|Ignorado, sem fila",
  gpsStale: "GPS too infrequent or stale|Zbyt rzadkie lub stare odczyty GPS|GPS veraltet oder zu selten|GPS antiguo o poco frecuente|GPS trop ancien ou trop rare|GPS vecchio o poco frequente|GPS antigo ou pouco frequente",
  gpsInaccurate: "GPS accuracy insufficient|Zbyt duży błąd GPS|GPS zu ungenau|GPS impreciso|GPS imprécis|GPS impreciso|GPS impreciso",
  gpsRecovery: "Waiting for regular GPS updates|Czekam na regularne odczyty GPS|Warte auf regelmäßige GPS-Daten|Esperando datos GPS regulares|En attente de relevés GPS réguliers|Attesa di dati GPS regolari|A aguardar dados GPS regulares",
  releaseLog:
    "Released|Zwolniono|Freigegeben|Liberado|Libéré|Rilasciato|Libertado",
  active: "Active|Aktywne|Aktiv|Activo|Actif|Attivo|Ativo",
  blocked: "Blocked|Zablokowano|Blockiert|Bloqueado|Bloqué|Bloccato|Bloqueado",
  idle: "Idle|Brak żądania|Inaktiv|Inactivo|Inactif|Inattivo|Inativo",
  open: "Open|Otwórz|Öffnen|Abrir|Ouvrir|Apri|Abrir",
  close: "Close|Zamknij|Schließen|Cerrar|Fermer|Chiudi|Fechar",
  createFirst:
    "Add a place in Places|Dodaj miejsce w zakładce Miejsca|Ort unter Orte hinzufügen|Añade un lugar en Lugares|Ajoutez un lieu dans Lieux|Aggiungi un luogo in Luoghi|Adicione um local em Locais",
  unlink:
    "Disconnect devices first|Najpierw odłącz urządzenia|Zuerst Geräte trennen|Desconecta los dispositivos|Déconnectez les appareils|Scollega i dispositivi|Desligue os dispositivos",

  noTrend:
    "Unknown trend|Nieznany kierunek|Richtung unbekannt|Dirección desconocida|Direction inconnue|Direzione sconosciuta|Direção desconhecida",
  horizon: "Horizon|Horyzont|Horizont|Horizonte|Horizon|Orizzonte|Horizonte",
  approaching:
    "Approaching|Zbliża się|Nähert sich|Acercándose|En approche|In avvicinamento|A aproximar-se",
  departing:
    "Departing|Oddala się|Entfernt sich|Alejándose|S’éloigne|In allontanamento|A afastar-se",
  stable: "Stable|Bez zmian|Stabil|Estable|Stable|Stabile|Estável",
  map: "Map|Mapa|Karte|Mapa|Carte|Mappa|Mapa",
  list: "List|Lista|Liste|Lista|Liste|Elenco|Lista",
  from: "From|Od|Von|Desde|Du|Da|De",
  to: "To|Do|Bis|Hasta|Au|A|Até",
  reset:
    "Clear filters|Wyczyść filtry|Filter löschen|Borrar filtros|Effacer les filtres|Cancella filtri|Limpar filtros",

  devices:
    "Devices|Urządzenia|Geräte|Dispositivos|Appareils|Dispositivi|Dispositivos",
  logs: "Journey log|Dziennik tras|Fahrtenbuch|Trayectos|Trajets|Percorsi|Percursos",
  settings:
    "Settings|Ustawienia|Einstellungen|Ajustes|Réglages|Impostazioni|Definições",
  car: "Car|Samochód|Auto|Coche|Voiture|Auto|Carro",
  tracker:
    "GPS tracker|Geolokalizator|GPS-Tracker|Localizador GPS|Balise GPS|Localizzatore GPS|Localizador GPS",
  speedEntity: "Speed entity (optional)|Encja prędkości (opcjonalnie)|Geschwindigkeitsentität (optional)|Entidad de velocidad (opcional)|Entité de vitesse (facultative)|Entità velocità (facoltativa)|Entidade de velocidade (opcional)",
  position: "Position|Pozycja|Position|Posición|Position|Posizione|Posição",
  destination:
    "Navigation destination|Cel nawigacji|Navigationsziel|Destino|Destination|Destinazione|Destino",
  presence:
    "Occupant present|Obecność w aucie|Person im Auto|Ocupante presente|Présence à bord|Persona a bordo|Ocupante presente",
  gear: "Gear|Bieg|Gang|Marcha|Rapport|Marcia|Mudança",
  name: "Name|Nazwa|Name|Nombre|Nom|Nome|Nome",
  place: "Place|Miejsce|Ort|Lugar|Lieu|Luogo|Local",
  inside: "Inside|W środku|Innen|Dentro|Intérieur|Dentro|Dentro",
  near: "Near|W pobliżu|In der Nähe|Cerca|Proche|Vicino|Perto",
  outside: "Outside|Poza strefą|Außerhalb|Fuera|Extérieur|Fuori|Fora",
  drive:
    "Inside + occupancy · P ↔ D/R|W domu i przy obecności · P ↔ D/R|Innen + Anwesenheit · P ↔ D/R|Dentro + presencia · P ↔ D/R|Intérieur + présence · P ↔ D/R|Dentro + presenza · P ↔ D/R|Dentro + presença · P ↔ D/R",
  navigate:
    "Require destination on arrival|Wymagaj celu przy przyjeździe|Ziel bei Ankunft erforderlich|Exigir destino al llegar|Exiger la destination à l’arrivée|Richiedi meta all’arrivo|Exigir destino à chegada",
  tolerance:
    "Tolerance|Tolerancja|Toleranz|Tolerancia|Tolérance|Tolleranza|Tolerância",
  save: "Save|Zapisz|Speichern|Guardar|Enregistrer|Salva|Guardar",
  edit: "Edit|Edytuj|Bearbeiten|Editar|Modifier|Modifica|Editar",
  remove: "Delete|Usuń|Löschen|Eliminar|Supprimer|Elimina|Eliminar",
  empty:
    "No data|Brak danych|Keine Daten|Sin datos|Aucune donnée|Nessun dato|Sem dados",
  online: "Connected|Połączono|Verbunden|Conectado|Connecté|Connesso|Ligado",
  disconnected:
    "Disconnected|Rozłączono|Getrennt|Desconectado|Déconnecté|Disconnesso|Desligado",
  unknown:
    "No GPS baseline|Brak pozycji odniesienia|GPS-Referenz fehlt|Sin referencia GPS|Sans référence GPS|Senza riferimento GPS|Sem referência GPS",
  arrival: "Arrival|Przyjazd|Ankunft|Llegada|Arrivée|Arrivo|Chegada",
  parkHome: "Parked after arrival|D/R → P po powrocie|Geparkt nach Ankunft|Aparcado al llegar|Stationnement au retour|Parcheggio al rientro|Estacionado no regresso",
  parkOutside: "Parked outside|Parking przed bramą|Vor dem Tor geparkt|Aparcado fuera|Stationné devant le portail|Parcheggio esterno|Estacionado no exterior",
  passed: "Passed by|Przejazd obok|Vorbeifahrt|Paso de largo|Passage sans entrée|Passaggio senza ingresso|Passagem sem entrada",
  departure: "Departure|Wyjazd|Abfahrt|Salida|Départ|Partenza|Partida",
  sample: "Update|Odczyt|Messung|Lectura|Relevé|Lettura|Leitura",
  sent: "Sent|Wysłano|Gesendet|Enviado|Envoyé|Inviato|Enviado",
  duplicate:
    "Duplicate|Powtórzenie|Duplikat|Duplicado|Doublon|Duplicato|Duplicado",
  pending:
    "Pending|Oczekiwanie|Ausstehend|Pendiente|En attente|In attesa|Pendente",
  error: "Error|Błąd|Fehler|Error|Erreur|Errore|Erro",
  saved: "Saved|Zapisano|Gespeichert|Guardado|Enregistré|Salvato|Guardado",
  requests: "Requests|Żądania|Anfragen|Solicitudes|Demandes|Richieste|Pedidos",
  language: "Language|Język|Sprache|Idioma|Langue|Lingua|Idioma",
  backup: "Backup|Kopia zapasowa|Sicherung|Copia|Sauvegarde|Backup|Cópia",
  restore:
    "Restore from JSON|Przywróć z JSON|JSON wiederherstellen|Restaurar JSON|Restaurer JSON|Ripristina JSON|Restaurar JSON",
  admin:
    "Admin-only widgets|Widżety tylko dla administratorów|Widgets nur für Admins|Widgets solo para administradores|Widgets réservés aux admins|Widget solo per amministratori|Widgets só para administradores",
  install:
    "Install integration and widgets|Zainstaluj integrację i widżety|Integration und Widgets installieren|Instalar integración y widgets|Installer l’intégration et les widgets|Installa integrazione e widget|Instalar integração e widgets",
  registryHelp:
    "Restart Core after installing. Existing geo_trigger: entries are imported automatically. Otherwise add GeoTrigger in Settings → Devices & services.|Po instalacji uruchom ponownie Core. Istniejący wpis geo_trigger: zostanie zaimportowany automatycznie. Jeśli go nie masz, dodaj GeoTrigger w Ustawienia → Urządzenia i usługi.|Core nach der Installation neu starten. geo_trigger: wird automatisch importiert. Sonst GeoTrigger unter Einstellungen → Geräte & Dienste hinzufügen.|Reinicia Core. Se importa geo_trigger: automáticamente. Si no existe, añade GeoTrigger en Ajustes → Dispositivos y servicios.|Redémarrez Core. L’entrée geo_trigger: est importée automatiquement. Sinon ajoutez GeoTrigger dans Paramètres → Appareils et services.|Riavvia Core. La voce geo_trigger: viene importata automaticamente. Altrimenti aggiungi GeoTrigger in Impostazioni → Dispositivi e servizi.|Reinicie o Core. A entrada geo_trigger: é importada automaticamente. Caso contrário, adicione GeoTrigger em Definições → Dispositivos e serviços.",
  widgetRestart:
    "Restart Core|Uruchom ponownie Core|Core neu starten|Reiniciar Core|Redémarrer Core|Riavvia Core|Reiniciar Core",
  widgetError:
    "Unavailable|Niedostępne|Nicht verfügbar|No disponible|Indisponible|Non disponibile|Indisponível",
  accessDenied:
    "Access denied|Brak dostępu|Zugriff verweigert|Acceso denegado|Accès refusé|Accesso negato|Acesso negado",
  hint: "Click the map to set the centre|Kliknij mapę, aby ustawić środek|Mitte per Klick setzen|Pulsa para fijar el centro|Cliquez pour définir le centre|Clicca per impostare il centro|Clique para definir o centro",
  loading: "Loading…|Ładowanie…|Wird geladen…|Cargando…|Chargement…|Caricamento…|A carregar…",
};
export const t = (lang, key) =>
  words[key]?.split("|")[languages.indexOf(resolveLanguage(lang))] || key;
export const format = t;
