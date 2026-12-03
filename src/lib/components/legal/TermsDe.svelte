<script lang="ts">
	import { resolve } from '$app/paths';
	import { langParam } from '#lib/i18n/href.ts';
</script>

<!-- Deutsche Fassung der AGB. Inhaltlich gleich wie TermsEn.svelte halten. -->
<p>
	Diese Bedingungen gelten für deine Nutzung von Pacecard (der „Dienst“), betrieben von
	<span class="owner">[OWNER: company name]</span>,
	<span class="owner">[OWNER: postal address]</span>
	(„wir“, „uns“). Kontakt:
	<span class="owner">[OWNER: contact email]</span>. Mit dem Erstellen eines Kontos oder dem Kauf
	eines Passes stimmst du diesen Bedingungen zu. Wie wir mit Personendaten umgehen, steht in der
	<a href={resolve('/[[lang=locale]]/privacy', { lang: langParam() })}>Datenschutzerklärung</a>.
</p>

<h2>1. Der Dienst</h2>
<p>
	Pacecard macht aus einer GPX-Strecke und deinen Trainingswerten eine Zielzeit-Prognose und, mit
	einem Pass, einen Rennplan: Wattvorgaben pro Radabschnitt, Tempo für die Laufstrecke, einen
	Verpflegungsplan, druckbare Sticker, ein Sperrbildschirm-Bild, ein Plan-PDF und einen teilbaren
	Fan-Link. Eine kostenlose Prognose (Zielzeit, Spanne und Zeiten pro Disziplin) gibt es ohne
	Zahlung.
</p>

<h2>2. Keine Beratung; Nutzung auf eigenes Risiko</h2>
<p>
	Prognosen und Vorgaben sind Schätzungen, berechnet aus den Werten, die du eingibst, und einem
	Modell für Physik und Renneinteilung. Tatsächliche Ergebnisse hängen von Wetter, Gesundheit,
	Streckenbedingungen und vielem mehr ab und können stark abweichen. Pacecard ist keine
	medizinische, Trainings- oder Ernährungsberatung. Teste Renneinteilung und Verpflegung im
	Training, bevor du sie im Rennen einsetzt, hör auf deinen Körper und befolge die Regeln des
	Veranstalters und die Anweisungen des medizinischen Personals. Du bist für deine eigene Sicherheit
	verantwortlich.
</p>
<p>
	Pacecard ist ein unabhängiges Produkt. Es ist weder mit IRONMAN noch mit einem anderen
	Veranstalter verbunden, wird von ihnen nicht unterstützt und nicht gesponsert. Rennnamen, die du
	eintippst, dienen nur zur Beschriftung deines Plans.
</p>

<h2>3. Dein Konto</h2>
<p>
	Du meldest dich mit einem Link per E-Mail oder mit Google an. Schütze den Zugang zu deinem
	E-Mail-Konto; wer den Link öffnen kann, kann sich als du anmelden. Du musst korrekte Angaben
	machen und darfst den Dienst nicht rechtswidrig nutzen, nicht versuchen, ihn zu stören oder zu
	überlasten, und ihn nicht automatisiert auslesen. Du kannst dein Konto jederzeit unter
	<a href={resolve('/account')}>Konto</a> löschen.
</p>

<h2>4. Pässe und Preise</h2>
<ul>
	<li>
		<b>Race Pass</b>: EUR 19 (CHF 19 für Kundinnen und Kunden in der Schweiz und in Liechtenstein,
		oder wenn du beim Bezahlen CHF wählst). Schaltet den ganzen Plan, die Exporte und den Fan-Link
		für ein Rennen frei.
	</li>
	<li>
		<b>Season Pass</b>: EUR 49 (CHF 49). Schaltet sie für beliebig viele deiner Rennen während 12
		Monaten ab Kauf frei.
	</li>
</ul>
<p>
	Die Preise sind in Euro oder Schweizer Franken (wählbar auf der Pass-Seite), einmalige Zahlungen
	(kein Abo, keine automatische Verlängerung) und enthalten die Mehrwertsteuer, wo sie anfällt; der
	Betrag inklusive Steuer wird beim Bezahlen angezeigt. Die Zahlung wickelt Stripe ab. Funktionen
	können mit der Zeit verbessert werden; die Kernfunktionen eines bereits gekauften Passes entfernen
	wir während seiner Laufzeit nicht.
</p>

<h2>5. Sofortige Bereitstellung und Widerrufsrecht</h2>
<p>
	Ein Pass ist ein digitaler Inhalt, der sofort nach der Zahlung bereitgestellt wird. Als
	Verbraucherin oder Verbraucher in der EU hast du bei Fernabsatzkäufen normalerweise ein
	Widerrufsrecht von 14 Tagen. Vor der Zahlung bitten wir dich, mit einem Häkchen zu bestätigen,
	dass du sofortigen Zugang willst und dass dein Widerrufsrecht mit der Bereitstellung des Inhalts
	erlischt. Den Zeitpunkt deiner Bestätigung speichern wir mit der Bestellung. Ohne Häkchen kannst
	du keinen Pass kaufen. Deine gesetzlichen Rechte bei Mängeln bleiben unberührt.
</p>
<p>
	<span class="owner">
		[OWNER: decide on a goodwill refund policy, for example a refund within N days if the plan could
		not be produced for your course.]
	</span>
	Wenn dir etwas irrtümlich belastet wurde oder ein Plan nicht erstellt werden kann, melde dich bei uns:
	Wir bringen es in Ordnung oder erstatten dir den Betrag. Ein erstatteter Pass wird deaktiviert.
</p>

<h2>6. Deine Inhalte</h2>
<p>
	Die Dateien und Werte, die du hochlädst, gehören weiterhin dir. Du gibst uns das Recht, sie zu
	speichern und zu verarbeiten, um den Dienst für dich zu betreiben, und, wenn du einen Fan-Link
	einschaltest, die in der Datenschutzerklärung beschriebenen beschränkten Angaben allen zu zeigen,
	die den Link haben. Lade nur Strecken hoch, die du verwenden darfst. Pläne, PDFs und Bilder, die
	wir für dich erstellen, darfst du für deine eigenen Rennen nutzen; bitte verkaufe sie nicht
	weiter.
</p>

<h2>7. Verfügbarkeit</h2>
<p>
	Wir bemühen uns, den Dienst verfügbar zu halten, versprechen aber keinen unterbrechungsfreien
	Betrieb. Wir können Funktionen ändern oder pausieren, etwa für Wartungsarbeiten. Halte für den
	Renntag eine gedruckte oder gespeicherte Kopie deines Plans bereit; dafür gibt es die Exporte.
</p>

<h2>8. Haftung</h2>
<p>
	Der Dienst wird bereitgestellt „wie er ist“. Soweit gesetzlich zulässig, haften wir nicht für
	indirekte Schäden oder Folgeschäden, für Rennergebnisse oder Verletzungen als Folge eines Plans
	oder für Schäden durch Ereignisse außerhalb unserer Kontrolle. Unsere gesamte Haftung dir
	gegenüber ist für jeden Anspruch auf den Betrag begrenzt, den du uns in den 12 Monaten vor dem
	Anspruch bezahlt hast. Nichts in diesen Bedingungen beschränkt eine Haftung, die gesetzlich nicht
	beschränkt werden kann, auch nicht für Vorsatz, grobe Fahrlässigkeit, Verletzungen von Leben oder
	Gesundheit und zwingende Verbraucherrechte.
	<span class="owner">[OWNER: lawyer to confirm wording for the jurisdictions served.]</span>
</p>

<h2>9. Vertragsende</h2>
<p>
	Du kannst den Dienst jederzeit nicht mehr nutzen und dein Konto löschen. Pässe werden beim Löschen
	nicht erstattet, außer wie in Abschnitt 5 beschrieben. Wir können Konten sperren oder schließen,
	die gegen diese Bedingungen verstoßen; wir sagen dir warum, außer das Gesetz verbietet es.
</p>

<h2>10. Änderungen</h2>
<p>
	Wir können diese Bedingungen anpassen. Über wesentliche Änderungen informieren wir angemeldete
	Nutzer mindestens 14 Tage vor deren Geltung per E-Mail. Für einen bereits gekauften Pass gelten
	Änderungen nicht für das, was er umfasst.
</p>

<h2>11. Anwendbares Recht und Streitigkeiten</h2>
<p>
	Diese Bedingungen unterstehen <span class="owner">[OWNER: governing law, e.g. Swiss law]</span>,
	Gerichtsstand ist <span class="owner">[OWNER: place of jurisdiction]</span>, ohne dass
	Verbraucherinnen und Verbrauchern der zwingende Schutz und die Gerichte ihres Wohnsitzlandes
	entzogen werden. Verbraucher in der EU können zudem die Plattform der Europäischen Kommission zur
	Online-Streitbeilegung nutzen.
</p>
