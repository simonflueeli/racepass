<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<!-- Deutsche Fassung der Datenschutzerklärung. Inhaltlich gleich wie PrivacyEn.svelte halten. -->
<p>
	Diese Erklärung beschreibt, welche Personendaten Pacecard („wir“, „uns“) erhebt, warum, und was du
	dagegen tun kannst. Pacecard wird betrieben von <span class="owner">[OWNER: company name]</span>,
	<span class="owner">[OWNER: postal address]</span> (Verantwortlicher). Kontakt für Fragen zum
	Datenschutz:
	<span class="owner">[OWNER: contact email]</span>. Wir beschränken die Daten auf das, was der
	Dienst braucht.
</p>

<h2>1. Was wir erheben</h2>
<p>
	<b>Konto.</b> Deine E-Mail-Adresse und einen Namen. Bei der Anmeldung per Link leiten wir den Namen
	aus deiner E-Mail-Adresse ab; bei der Anmeldung mit Google erhalten wir von Google deinen Namen, deine
	E-Mail-Adresse und die Adresse deines Profilbilds. Wir speichern keine Passwörter.
</p>
<p>
	<b>Rennpläne.</b> Name, Datum, Startzeit und Distanz des Rennens; die GPX-Dateien deiner Strecken (die
	Originaldatei und eine ausgewertete Fassung mit Höhen und Abschnitten); Verpflegungsstellen; deine Trainingswerte
	(Schwimmtempo, FTP, Laufschwelle, Körpergewicht, Schweißrate, Salzverlust, Sitzposition) und die Pläne,
	die wir daraus berechnen. Eine GPX-Datei kann verraten, wo du wohnst, wenn deine Strecke zu Hause beginnt.
	Bitte prüfe das vor dem Hochladen.
</p>
<p>
	<b>Sitzungen.</b> Wenn du angemeldet bist, speichern wir einen Sitzungseintrag mit einem zufälligen
	Token, deiner IP-Adresse und dem User-Agent deines Browsers, zur Sicherheit und damit du bis zu 30 Tage
	angemeldet bleibst.
</p>
<p>
	<b>Käufe.</b> Welchen Pass du gekauft hast (Race Pass oder Season Pass), für welches Rennen, wann, und
	die Referenz der Stripe-Checkout-Sitzung. Zahlungsdaten gibst du bei Stripe ein; sie erreichen unsere
	Server nie. Stripe kann zudem eine Rechnungsadresse erfassen, um die Mehrwertsteuer zu berechnen.
</p>
<p>
	<b>Fan-Link.</b> Wenn du für ein Rennen einen Fan-Link einschaltest, ist die Seite für alle öffentlich,
	die den Link haben. Sie zeigt deinen Vornamen, Name und Datum des Rennens sowie deine geplanten Zeiten
	und Zuschauerpunkte. Sie zeigt weder deine E-Mail-Adresse noch Gewicht, Leistungswerte oder Streckendatei.
	Die Seite bittet Suchmaschinen, sie nicht zu indexieren. Du kannst sie jederzeit ausschalten.
</p>
<p>
	<b>Technische Logs.</b> Cloudflare verarbeitet Anfragen (IP-Adresse, URL, User-Agent), um die Website
	auszuliefern und vor Missbrauch zu schützen. Unsere Fehlerlogs enthalten eine Fehler-ID, das Seitenmuster
	und eine bereinigte Fehlermeldung; E-Mail-Adressen und Tokens entfernen wir vor dem Protokollieren.
</p>

<h2>2. Was auf deinem Gerät bleibt</h2>
<ul>
	<li>
		<b>Entwürfe.</b> Solange du einen Plan vor der Anmeldung erstellst, liegt dein Entwurf (Strecke und
		Werte) im lokalen Speicher deines Browsers (IndexedDB) auf deinem Gerät. Er wird uns erst gesendet,
		wenn du das Rennen speicherst oder eine Prognose anforderst. Wenn du die Website-Daten löschst, ist
		er weg.
	</li>
	<li>
		<b>PDFs und Bilder.</b> Sticker-Bögen, Plan-PDFs und das Sperrbildschirm-Bild werden in deinem Browser
		erstellt. Sie werden nicht hochgeladen.
	</li>
	<li>
		<b>.FIT-Dateien.</b> Für die Rennanalyse werden .FIT-Dateien deiner Uhr in deinem Browser gelesen.
		Wir speichern nur die daraus abgeleitete Zusammenfassung (Zeiten pro Disziplin, Durchschnittswerte
		für Leistung, Tempo und Puls pro Disziplin und Streckenabschnitt) und deine freiwilligen Angaben zur
		Verpflegung. Die Originaldateien (bis zu 3 pro Rennen) werden nur hochgeladen, wenn du „Originaldatei
		in meinem Konto behalten“ ankreuzt; sie sind dann Teil deines Datenexports und werden mit der Analyse,
		dem Rennen oder deinem Konto gelöscht. Mit einem Race Pass schreiben wir dir am Tag nach dem Rennen
		einmal eine E-Mail und fragen nach deiner Renndatei, außer du schaltest das in deinem Konto oder über
		den Link in dieser E-Mail aus.
	</li>
	<li>
		<b>Offline-Kopie.</b> Damit die App beim Rennen funktioniert, speichert sie ihre eigenen Dateien und
		die Pläne, die du angesehen hast, im Cache deines Browsers.
	</li>
</ul>

<h2>3. Cookies und ähnliche Technologien</h2>
<p>
	Wir verwenden drei Cookies: das Sitzungs-Cookie, das dich angemeldet hält (HttpOnly, SameSite=Lax,
	auf der Live-Website Secure, bis zu 30 Tage), <code>pc_currency</code>, das nur speichert, ob du
	Preise in EUR oder CHF sehen willst, und <code>pc_locale</code>, das nur die gewählte Sprache
	speichert (Englisch oder Deutsch). Alle sind für den von dir gewünschten Dienst unbedingt nötig,
	darum zeigen wir kein Einwilligungsbanner. Das Land, das Cloudflare aus deiner IP-Adresse
	ableitet, nutzen wir nur für die voreingestellte Währung; es wird nicht gespeichert. Wir verwenden
	keine Werbe-, Analyse- oder Tracking-Cookies. Den lokalen Speicher deines Browsers (siehe oben)
	nutzen wir nur, damit die App funktioniert.
</p>

<h2>4. Wofür wir deine Daten nutzen (Rechtsgrundlagen)</h2>
<ul>
	<li>
		Um den Dienst zu erbringen, den du angefragt hast: dein Konto, Pläne, Exporte, Fan-Link und
		Pässe (Vertrag).
	</li>
	<li>
		Um den Dienst sicher zu halten, Missbrauch zu verhindern und Fehler zu beheben (berechtigtes
		Interesse).
	</li>
	<li>Um Buchhaltungs- und Steuerunterlagen zu Käufen zu führen (rechtliche Pflicht).</li>
	<li>Anmelde-E-Mails und Quittungen sind Service-Nachrichten. Wir senden keine Werbe-E-Mails.</li>
</ul>
<p>
	Wir verkaufen deine Daten nicht und betreiben kein Profiling und keine automatisierten
	Entscheidungen mit rechtlicher Wirkung.
</p>

<h2>5. Wer deine Daten verarbeitet</h2>
<ul>
	<li>
		<b>Cloudflare, Inc.</b> Hosting, Datenbank (D1), Dateispeicher (R2) und Netzwerksicherheit.
		<span class="owner">[OWNER: confirm EU jurisdiction is set for D1 and R2]</span>
	</li>
	<li>
		<b>Stripe</b> (Stripe Payments Europe, Ltd. und verbundene Unternehmen). Zahlungsabwicklung und Steuerberechnung.
		Für Zahlungsdaten ist Stripe eigenständig verantwortlich.
	</li>
	<li><b>Resend</b> versendet die Anmelde-E-Mails (deine E-Mail-Adresse und den Link).</li>
	<li>
		<b>Google</b>, nur wenn du „Weiter mit Google“ wählst.
	</li>
</ul>
<p>
	Einige dieser Anbieter sitzen in den USA oder können von dort auf Daten zugreifen. Verlassen Daten
	den EWR, die Schweiz oder das Vereinigte Königreich, stützt sich das auf Angemessenheitsbeschlüsse
	(etwa das EU-US Data Privacy Framework) oder auf Standardvertragsklauseln.
</p>

<h2>6. Wie lange wir Daten aufbewahren</h2>
<ul>
	<li>Konto, Rennen, Strecken, Pläne und Dateien: bis du sie oder dein Konto löschst.</li>
	<li>Sitzungen: bis zu 30 Tage nach der letzten Nutzung. Anmeldelinks: 15 Minuten.</li>
	<li>
		Kaufbelege: so lange, wie es das Gesetz für Buchhaltung und Steuern verlangt <span
			class="owner"
		>
			[OWNER: confirm period, usually 10 years]
		</span>. Nach dem Löschen eines Kontos behalten wir von jedem Kauf nur einen anonymisierten
		Eintrag (Stripe-Zahlungsreferenz, Pass-Art, Betrag, Datum; kein Name, keine E-Mail, kein Rennen)
		für Rückerstattungen, Streitfälle und Steuern, neben den Unterlagen bei Stripe.
	</li>
	<li>
		Datenbank-Sicherungen (Cloudflare D1 Time Travel) können gelöschte Daten bis zu 30 Tage
		enthalten.
	</li>
	<li>Server-Logs: eine kurze, von Cloudflare festgelegte Zeit.</li>
</ul>

<h2>7. Deine Rechte</h2>
<p>
	Wenn du in der EU/im EWR, im Vereinigten Königreich oder in der Schweiz bist, hast du das Recht
	auf Auskunft, Berichtigung, Löschung, Einschränkung und Übertragung deiner Daten, auf Widerspruch
	gegen eine Verarbeitung aufgrund berechtigter Interessen und auf Beschwerde bei deiner
	Datenschutzbehörde (in der Schweiz beim EDÖB).
</p>
<ul>
	<li>
		<b>Deine Daten herunterladen.</b> Melde dich an, geh zu <a href={resolve('/account')}>Konto</a> und
		wähle „Meine Daten herunterladen“: Du bekommst eine JSON-Datei mit allem, was wir über dich speichern.
	</li>
	<li>
		<b>Dein Konto löschen.</b> Unter <a href={resolve('/account')}>Konto</a> kannst du dein Konto, deine
		Rennen, Strecken und hochgeladenen Dateien sofort und endgültig löschen.
	</li>
	<li>
		Alles andere: Schreib an <span class="owner">[OWNER: contact email]</span>. Wir antworten
		innerhalb eines Monats.
	</li>
</ul>

<h2>8. Kinder</h2>
<p>
	Pacecard richtet sich nicht an Kinder unter 16 Jahren, und wir erheben wissentlich keine Daten von
	ihnen.
</p>

<h2>9. Sicherheit</h2>
<p>
	Die Verbindung ist mit HTTPS verschlüsselt. Zugriff auf Daten hat nur dein angemeldetes Konto, und
	bezahlte Pläne werden erst auf unseren Servern berechnet, wenn der Kauf bestätigt ist. Kein System
	ist vollkommen sicher; betrifft dich eine Datenpanne, informieren wir dich und die Behörden, wie
	es das Gesetz verlangt.
</p>

<h2>10. Änderungen</h2>
<p>
	Wir passen diese Seite an, wenn sich unser Vorgehen ändert, und zeigen das Datum oben an. Über
	wesentliche Änderungen informieren wir angemeldete Nutzer per E-Mail.
</p>
