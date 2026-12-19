// Per-locale content for the HOME page (src/pages/index.astro).
// English is the source of truth and lives in `en` with ALL keys.
// Other locales start empty; translators fill them and missing keys
// fall back to English via getHomeContent().
//
// Values that contain HTML entities or inline markup (e.g. &amp;, &nbsp;,
// &#8209;) are rendered in the component with `set:html`, so keep the raw
// entity text here. Plain-text values are rendered with `{ }`.

import type { Lang } from '../ui';

export const home = {
  en: {
    // SEO / <head> (passed as props to BaseLayout — plain strings, not HTML)
    meta: { title: "AWS, Cloud Security & DevOps Consultant", description: "Independent AWS, cloud security, and DevOps consultant. Cut cloud bills 20–40%, fix security gaps, plan disaster recovery, and stop outages. Free 30-min call." },
    heroTitle: "Make your cloud faster, safer, and cheaper to run.",
    heroSubhead: "Independent AWS, cloud security, and DevOps consultant with 6+ years running bank and SaaS cloud systems. I close security gaps, plan disaster recovery, prevent outages, and cut cloud bills 20\u201140%.",
    methodLink: "See services",
    projectsLink: "Benchmarks & projects",
    selectedWork: "Selected work",
    chatterShort: "Private messaging",
    kayberShort: "Typing practice",
    hindsightShort: "Memory for AI agents",
    ctaBookCall: 'Book a free 30-min call',

    servicesKicker: 'What I do',
    servicesHeading: "Where I can help",
    serviceCard1Title: 'Cost &amp; reliability',
    serviceCard1Body:
      'Find the line items quietly draining your budget and cut them — right-sizing, autoscaling, bin-packing, killing idle spend — then make deploys boring enough that nobody gets paged at 3am. Boring beats clever.',
    serviceCard2Title: 'Kubernetes',
    serviceCard2Body:
      "Kubernetes — but only if you actually need it. Set up to grow when traffic spikes and shrink (with the bill) when it doesn't, minus the thousands of lines of YAML nobody understands.",
    serviceCard3Title: 'Cloud migration',
    serviceCard3Body:
      "Get onto AWS or GCP without a scary big-bang weekend. We move what's worth moving, skip what isn't, and keep everything running while we do it.",
    serviceCard4Title: 'CI/CD &amp; IaC',
    serviceCard4Body:
      'Make shipping a non-event: you push, it deploys, everyone moves on. The whole setup lives in Terraform — reviewed, versioned, and rebuildable from scratch.',
    roadEndText:
      'The goal: fast, secure cloud systems your own team can run with confidence — no lock-in and no surprise outages.',
    servicesMoreLead: 'Beyond ops, I also ',
    servicesMoreArchitecture: 'review architecture',
    servicesMoreAudit: ' audit AI-built apps',
    servicesMoreIdea: ' take ideas to production',
    servicesMoreAll: 'See all services →',

    // Process
    processKicker: 'How it works',
    processHeading: 'From first call to production',
    step1Title: 'Audit',
    step1Body:
      'A free call and a look at your stack. I find the quick wins and the real risks — no jargon, no upsell.',
    step2Title: 'Plan',
    step2Body:
      'A clear, prioritized roadmap with effort, cost, and expected impact. You decide what gets done and when.',
    step3Title: 'Ship',
    step3Body:
      'I implement alongside your team, document everything, and leave you able to run it without me.',

    // Flagship / side project
    flagshipKicker: 'Project notes',
    flagshipHeading: "Building Chatter, a private messenger",
    flagshipLead:
      "A messenger for everyday conversations, with encrypted private chats, voice calls and optional Shield metadata protection through Tor onion routing and anonymous mailboxes. Rust and Slint share the application core and interface across platform builds. Go, Protobuf/Connect RPC, HTTP/3/QUIC, PostgreSQL, Redis and Temporal power the service. Platform support varies; Android and Linux are the current development focus.",
    flagshipStat1Value: '1',
    flagshipStat1Label: ' codebase',
    flagshipStat2Value: 'Go',
    flagshipStat2Label: ' backend',
    flagshipStat3Value: 'Rust',
    flagshipStat3Label: ' client',
    flagshipStat4Value: 'Signal',
    flagshipStat4Label: ' E2E',
    flagshipStat5Value: "Closed alpha",
    flagshipStat5Label: "",
    flagshipMoreCta: 'More on Chatter →',
    flagshipAllProjects: 'All projects →',

    // About
    aboutKicker: "Who you'd work with",
    aboutHeading: "Real production experience, zero jargon",
    aboutBody: "For the past 6+ years I've kept high-stakes cloud systems running — including a bank's core login and access platform on AWS. I focus on cloud security, disaster recovery, performance, and cutting wasted spend, working hands-on until the root cause is fixed.",

    faqKicker: 'Questions',
    faqHeading: 'Before you book a call',
    faq1Q: 'What does a cloud security & DevOps consultant actually do for my team?',
    faq1A:
      "I find what's insecure, slow, fragile, or overpriced in your cloud setup and fix it — from locking down access and planning disaster recovery to cutting monthly AWS bills 20–40%. Then I hand everything over so your own team can run it without depending on me.",
    faq2Q: 'Will migrating to the cloud cause downtime?',
    faq2A:
      'No scary big-bang weekend. We move one piece at a time, keep production running the whole way, and roll back the moment anything looks off. Most migrations finish without users noticing.',
    faq3Q: 'Do I actually need Kubernetes?',
    faq3A:
      "Honestly, often not. If a handful of containers or managed services do the job, that's what you get. Kubernetes only goes in when your scale or complexity actually earns the extra moving parts.",
    faq4Q: 'How do you charge?',
    faq4A:
      'It starts with a free call and a look at your stack. From there you get a fixed-scope proposal or a day rate — your choice. You approve the plan and the cost before any work begins.',
    faq5Q: 'How soon can we start, and do you work with my existing team?',
    faq5A:
      'Usually within a week or two. I work alongside your engineers rather than over them, document everything as I go, and hand it over so nothing depends on me being around.',

    // Final CTA band
    ctaBandHeading: "What are you working on?",
    ctaBandBody: "Dealing with high AWS bills, security worries, fragile deployments, or a risky upgrade? Book a free 30-minute call and we’ll look at it together.",

    latestPosts: 'Latest Posts',
    viewAllPosts: 'View all posts →',
  },
  de: {
    meta: { title: "Software und Infrastruktur", description: "Ich arbeite an Cloud-Infrastruktur und schreibe Software in Rust und Go. Hier teile ich, was ich ausprobiert habe, was schiefging und was ich geändert habe." },
    heroTitle: "Ich entwickle Software und betreue die Systeme, auf denen sie läuft.",
    heroSubhead: "Ich arbeite an Cloud-Infrastruktur und schreibe Software in Rust und Go. Hier teile ich, was ich ausprobiert habe, was schiefging und was ich geändert habe.",
    methodLink: "Wie ich arbeite",
    projectsLink: "Alle Projekte",
    selectedWork: "Ausgewählte Projekte",
    chatterShort: "Private Nachrichten",
    kayberShort: "Tipptraining",
    hindsightShort: "Gedächtnis für KI-Agenten",
    ctaBookCall: 'Kostenloses Erstgespräch buchen',

    servicesKicker: 'Was ich mache',
    servicesHeading: "Wobei ich helfen kann",
    serviceCard1Title: 'Kosten &amp; Zuverlässigkeit',
    serviceCard1Body:
      'Die Posten finden, die still Ihr Budget auffressen, und sie streichen — Right-Sizing, Autoscaling, Bin-Packing, Schluss mit ungenutzten Ressourcen — und dann Deployments so langweilig machen, dass niemand um 3 Uhr nachts geweckt wird. Langweilig schlägt clever.',
    serviceCard2Title: 'Kubernetes',
    serviceCard2Body:
      'Kubernetes — aber nur, wenn Sie es wirklich brauchen. So aufgesetzt, dass es bei Lastspitzen mitwächst und (samt Rechnung) wieder schrumpft, wenn nicht — ohne die tausenden Zeilen YAML, die keiner versteht.',
    serviceCard3Title: 'Cloud-Migration',
    serviceCard3Body:
      'Auf AWS oder GCP umziehen — ohne riskantes Big-Bang-Wochenende. Wir verlagern, was sich lohnt, lassen den Rest weg und halten alles am Laufen, während wir es tun.',
    serviceCard4Title: 'CI/CD &amp; IaC',
    serviceCard4Body:
      'Releases zum Nicht-Ereignis machen: Sie pushen, es deployt, alle machen weiter. Das ganze Setup lebt in Terraform — reviewt, versioniert und von Grund auf neu aufbaubar.',
    roadEndText:
      'Wohin das führt: Infrastruktur, über die Sie nicht mehr nachdenken müssen — damit Ihr Team wieder das Produkt baut, statt Server zu hüten.',
    servicesMoreLead: 'Über den Betrieb hinaus kann ich auch ',
    servicesMoreArchitecture: 'Architektur prüfen',
    servicesMoreAudit: ' KI-Apps auditieren',
    servicesMoreIdea: ' Ideen in Produktion bringen',
    servicesMoreAll: 'Alle Leistungen ansehen →',

    processKicker: 'So läuft es ab',
    processHeading: 'Vom ersten Gespräch bis in die Produktion',
    step1Title: 'Analyse',
    step1Body:
      'Ein kostenloses Gespräch und ein Blick auf Ihren Stack. Ich finde die schnellen Erfolge und die echten Risiken — kein Fachchinesisch, kein Upselling.',
    step2Title: 'Plan',
    step2Body:
      'Eine klare, priorisierte Roadmap mit Aufwand, Kosten und erwarteter Wirkung. Sie entscheiden, was wann umgesetzt wird.',
    step3Title: 'Umsetzen',
    step3Body:
      'Ich setze gemeinsam mit Ihrem Team um, dokumentiere alles und versetze Sie in die Lage, es ohne mich zu betreiben.',

    flagshipKicker: 'Nebenprojekt, echte Anforderungen',
    flagshipHeading: 'Ich baue solo einen Ende-zu-Ende-verschlüsselten Messenger',
    flagshipLead:
      "Ein Messenger für den Alltag: verschlüsselte private Chats, Sprachanrufe und optionaler Metadatenschutz durch Shield, Tor-Onion-Routing und anonyme Postfächer. Rust und Slint teilen Kern und Oberfläche zwischen Plattform-Builds. Go, Protobuf/Connect RPC, HTTP/3/QUIC, PostgreSQL, Redis und Temporal betreiben den Dienst. Android und Linux stehen derzeit im Fokus.",
    flagshipStat1Value: '1',
    flagshipStat1Label: ' Codebase',
    flagshipStat2Value: 'Go',
    flagshipStat2Label: ' Backend',
    flagshipStat3Value: 'Rust',
    flagshipStat3Label: ' Client',
    flagshipStat4Value: 'Signal',
    flagshipStat4Label: ' E2E',
    flagshipStat5Value: "Geschlossene Alpha",
    flagshipStat5Label: "",
    flagshipMoreCta: 'Mehr über Chatter →',
    flagshipAllProjects: 'Alle Projekte →',

    aboutKicker: 'Mit wem Sie arbeiten',
    aboutHeading: 'Hallo, ich bin Alexandru',
    aboutBody: "Anfangs schrieb ich über Deployments und Infrastruktur. Mit Chatter begann ich, mich mit nativen Clients und Netzwerken zu beschäftigen. Am liebsten fange ich mit einem reproduzierbaren Fehler an.",

    faqKicker: 'Fragen',
    faqHeading: 'Bevor Sie ein Gespräch buchen',
    faq1Q: 'Was macht ein DevOps-Berater eigentlich für mein Team?',
    faq1A:
      'Ich finde, was in Ihrer Infrastruktur langsam, teuer oder fragil ist, und behebe es — und richte dann alles so ein, dass Ihr eigenes Team es nach meinem Weggang betreiben kann. Das Ziel ist, mich überflüssig zu machen, nicht Sie an mich zu binden.',
    faq2Q: 'Führt die Migration in die Cloud zu Ausfallzeiten?',
    faq2A:
      'Kein riskantes Big-Bang-Wochenende. Wir verlagern Stück für Stück, halten die Produktion durchgehend am Laufen und rollen sofort zurück, sobald etwas komisch aussieht. Die meisten Migrationen laufen durch, ohne dass Nutzer etwas merken.',
    faq3Q: 'Brauche ich wirklich Kubernetes?',
    faq3A:
      'Ehrlich gesagt oft nicht. Wenn eine Handvoll Container oder Managed Services den Job erledigen, bekommen Sie genau das. Kubernetes kommt nur ins Spiel, wenn Ihre Größe oder Komplexität die zusätzlichen beweglichen Teile wirklich rechtfertigt.',
    faq4Q: 'Wie rechnen Sie ab?',
    faq4A:
      'Es beginnt mit einem kostenlosen Gespräch und einem Blick auf Ihren Stack. Danach erhalten Sie ein Angebot mit festem Umfang oder einen Tagessatz — Ihre Wahl. Sie genehmigen Plan und Kosten, bevor die Arbeit beginnt.',
    faq5Q: 'Wie schnell können wir starten, und arbeiten Sie mit meinem bestehenden Team?',
    faq5A:
      'Meist innerhalb von ein bis zwei Wochen. Ich arbeite mit Ihren Entwicklern zusammen, nicht über sie hinweg, dokumentiere alles unterwegs und übergebe so, dass nichts von meiner Anwesenheit abhängt.',

    ctaBandHeading: "Woran arbeiten Sie?",
    ctaBandBody: "Erzählen Sie mir, wo Sie gerade feststecken. Wir können uns das gemeinsam in einer halben Stunde ansehen.",

    latestPosts: 'Neueste Beiträge',
    viewAllPosts: 'Alle Beiträge ansehen →',
  },
  es: {
    meta: { title: "Software e infraestructura", description: "Soy Alexandru. Trabajo con infraestructura en la nube y escribo software en Rust y Go. Aquí cuento qué probé, qué salió mal y qué cambié." },
    heroTitle: "Desarrollo software y cuido los sistemas que lo ejecutan.",
    heroSubhead: "Trabajo con infraestructura en la nube y escribo software en Rust y Go. Aquí cuento qué probé, qué salió mal y qué cambié.",
    methodLink: "Cómo trabajo",
    projectsLink: "Todos los proyectos",
    selectedWork: "Proyectos destacados",
    chatterShort: "Mensajería privada",
    kayberShort: "Mecanografía",
    hindsightShort: "Memoria para agentes de IA",
    ctaBookCall: 'Reserva una llamada gratuita',

    servicesKicker: 'Qué hago',
    servicesHeading: "En qué puedo ayudar",
    serviceCard1Title: 'Costes &amp; fiabilidad',
    serviceCard1Body:
      'Encontrar las partidas que drenan tu presupuesto en silencio y eliminarlas — right-sizing, autoescalado, bin-packing, acabar con los recursos ociosos — y luego hacer los despliegues tan aburridos que nadie reciba una alerta a las 3 de la madrugada. Lo aburrido gana a lo ingenioso.',
    serviceCard2Title: 'Kubernetes',
    serviceCard2Body:
      'Kubernetes — pero solo si de verdad lo necesitas. Configurado para crecer cuando el tráfico se dispara y encogerse (junto con la factura) cuando no, sin las miles de líneas de YAML que nadie entiende.',
    serviceCard3Title: 'Migración a la nube',
    serviceCard3Body:
      'Múdate a AWS o GCP sin un temible fin de semana de big bang. Movemos lo que vale la pena mover, dejamos lo que no, y mantenemos todo funcionando mientras lo hacemos.',
    serviceCard4Title: 'CI/CD &amp; IaC',
    serviceCard4Body:
      'Convierte cada release en un no-evento: haces push, se despliega, todos siguen a lo suyo. Todo el setup vive en Terraform — revisado, versionado y reconstruible desde cero.',
    roadEndText:
      'A dónde lleva esto: una infraestructura en la que puedes dejar de pensar — para que tu equipo vuelva a construir el producto, no a cuidar servidores.',
    servicesMoreLead: 'Más allá de las ops, también puedo ',
    servicesMoreArchitecture: 'revisar arquitecturas',
    servicesMoreAudit: ' auditar apps hechas con IA',
    servicesMoreIdea: ' llevar ideas a producción',
    servicesMoreAll: 'Ver todos los servicios →',

    processKicker: 'Cómo funciona',
    processHeading: 'De la primera llamada a producción',
    step1Title: 'Auditoría',
    step1Body:
      'Una llamada gratuita y un vistazo a tu stack. Encuentro las victorias rápidas y los riesgos reales — sin jerga, sin ventas de más.',
    step2Title: 'Plan',
    step2Body:
      'Una hoja de ruta clara y priorizada con esfuerzo, coste e impacto esperado. Tú decides qué se hace y cuándo.',
    step3Title: 'Entregar',
    step3Body:
      'Implemento junto a tu equipo, documento todo y te dejo capaz de operarlo sin mí.',

    flagshipKicker: 'Proyecto paralelo, retos reales',
    flagshipHeading: 'Estoy construyendo en solitario un mensajero cifrado de extremo a extremo',
    flagshipLead:
      "Un mensajero para el día a día: chats privados cifrados, llamadas de voz y protección opcional de metadatos con Shield, rutas onion de Tor y buzones anónimos. Rust y Slint comparten el núcleo y la interfaz entre compilaciones. Go, Protobuf/Connect RPC, HTTP/3/QUIC, PostgreSQL, Redis y Temporal impulsan el servicio. Android y Linux son el foco actual.",
    flagshipStat1Value: '1',
    flagshipStat1Label: ' base de código',
    flagshipStat2Value: 'Go',
    flagshipStat2Label: ' backend',
    flagshipStat3Value: 'Rust',
    flagshipStat3Label: ' cliente',
    flagshipStat4Value: 'Signal',
    flagshipStat4Label: ' E2E',
    flagshipStat5Value: "Alfa cerrada",
    flagshipStat5Label: "",
    flagshipMoreCta: 'Más sobre Chatter →',
    flagshipAllProjects: 'Todos los proyectos →',

    aboutKicker: 'Con quién trabajarías',
    aboutHeading: 'Hola, soy Alexandru',
    aboutBody: "Empecé escribiendo sobre despliegues e infraestructura. Con Chatter aprendí más sobre clientes nativos y redes. Me gusta empezar por un fallo que puedo reproducir.",

    faqKicker: 'Preguntas',
    faqHeading: 'Antes de reservar una llamada',
    faq1Q: '¿Qué hace realmente un consultor DevOps por mi equipo?',
    faq1A:
      'Encuentro lo que es lento, caro o frágil en tu infraestructura y lo arreglo — y luego lo dejo montado para que tu propio equipo pueda operarlo cuando me vaya. El objetivo es hacerme innecesario, no atarte a mí.',
    faq2Q: '¿Migrar a la nube causará downtime?',
    faq2A:
      'Nada de temibles fines de semana de big bang. Movemos una pieza a la vez, mantenemos la producción funcionando todo el tiempo y revertimos en cuanto algo pinta mal. La mayoría de las migraciones terminan sin que los usuarios lo noten.',
    faq3Q: '¿De verdad necesito Kubernetes?',
    faq3A:
      'Sinceramente, a menudo no. Si un puñado de contenedores o servicios gestionados hacen el trabajo, eso es lo que tendrás. Kubernetes solo entra cuando tu escala o complejidad justifican de verdad las piezas móviles extra.',
    faq4Q: '¿Cómo cobras?',
    faq4A:
      'Empieza con una llamada gratuita y un vistazo a tu stack. A partir de ahí recibes una propuesta de alcance cerrado o una tarifa por día — tú eliges. Apruebas el plan y el coste antes de empezar cualquier trabajo.',
    faq5Q: '¿En cuánto tiempo podemos empezar y trabajas con mi equipo actual?',
    faq5A:
      'Normalmente en una o dos semanas. Trabajo junto a tus ingenieros, no por encima de ellos, documento todo sobre la marcha y hago el traspaso para que nada dependa de que yo esté.',

    ctaBandHeading: "¿En qué estás trabajando?",
    ctaBandBody: "Cuéntame dónde te has atascado. Podemos dedicar media hora a verlo juntos.",

    latestPosts: 'Últimas entradas',
    viewAllPosts: 'Ver todas las entradas →',
  },
  pt: {
    meta: { title: "Software e infraestrutura", description: "Sou o Alexandru. Trabalho com infraestrutura na nuvem e escrevo software em Rust e Go. Aqui partilho o que experimentei, o que correu mal e o que mudei." },
    heroTitle: "Desenvolvo software e cuido dos sistemas onde ele corre.",
    heroSubhead: "Trabalho com infraestrutura na nuvem e escrevo software em Rust e Go. Aqui partilho o que experimentei, o que correu mal e o que mudei.",
    methodLink: "Como trabalho",
    projectsLink: "Todos os projetos",
    selectedWork: "Projetos em destaque",
    chatterShort: "Mensagens privadas",
    kayberShort: "Treino de digitação",
    hindsightShort: "Memória para agentes de IA",
    ctaBookCall: 'Agende uma conversa inicial gratuita',

    servicesKicker: 'O que eu faço',
    servicesHeading: "Como posso ajudar",
    serviceCard1Title: 'Custos &amp; confiabilidade',
    serviceCard1Body:
      'Encontrar os itens que drenam seu orçamento em silêncio e cortá-los — right-sizing, autoescalonamento, bin-packing, acabar com recursos ociosos — e então deixar os deploys sem graça o suficiente para ninguém ser acionado às 3 da manhã. Sem graça vence esperto.',
    serviceCard2Title: 'Kubernetes',
    serviceCard2Body:
      'Kubernetes — mas só se você realmente precisar. Configurado para crescer quando o tráfego dispara e encolher (junto com a conta) quando não, sem as milhares de linhas de YAML que ninguém entende.',
    serviceCard3Title: 'Migração para nuvem',
    serviceCard3Body:
      'Vá para a AWS ou GCP sem um fim de semana de big bang assustador. Movemos o que vale a pena mover, deixamos de fora o que não vale e mantemos tudo funcionando enquanto isso.',
    serviceCard4Title: 'CI/CD &amp; IaC',
    serviceCard4Body:
      'Transforme cada release em um não-evento: você faz o push, o deploy acontece, todos seguem em frente. Toda a configuração vive no Terraform — revisada, versionada e reconstruível do zero.',
    roadEndText:
      'Aonde isso leva: uma infraestrutura em que você pode parar de pensar — para o seu time voltar a construir o produto, não a cuidar de servidores.',
    servicesMoreLead: 'Além do ops, também posso ',
    servicesMoreArchitecture: 'revisar arquiteturas',
    servicesMoreAudit: ' auditar apps feitos com IA',
    servicesMoreIdea: ' levar ideias à produção',
    servicesMoreAll: 'Ver todos os serviços →',

    processKicker: 'Como funciona',
    processHeading: 'Da primeira conversa à produção',
    step1Title: 'Diagnóstico',
    step1Body:
      'Uma conversa gratuita e uma olhada no seu stack. Encontro os ganhos rápidos e os riscos reais — sem jargão, sem empurrar serviço.',
    step2Title: 'Plano',
    step2Body:
      'Um roteiro claro e priorizado com esforço, custo e impacto esperado. Você decide o que é feito e quando.',
    step3Title: 'Entregar',
    step3Body:
      'Implemento junto com o seu time, documento tudo e deixo você capaz de tocar sem mim.',

    flagshipKicker: 'Projeto paralelo, desafios reais',
    flagshipHeading: 'Estou construindo sozinho um mensageiro com criptografia de ponta a ponta',
    flagshipLead:
      "Um mensageiro para o dia a dia: chats privados criptografados, chamadas de voz e proteção opcional de metadados com Shield, roteamento onion do Tor e caixas anônimas. Rust e Slint compartilham o núcleo e a interface entre compilações. Go, Protobuf/Connect RPC, HTTP/3/QUIC, PostgreSQL, Redis e Temporal sustentam o serviço. Android e Linux são o foco atual.",
    flagshipStat1Value: '1',
    flagshipStat1Label: ' base de código',
    flagshipStat2Value: 'Go',
    flagshipStat2Label: ' backend',
    flagshipStat3Value: 'Rust',
    flagshipStat3Label: ' cliente',
    flagshipStat4Value: 'Signal',
    flagshipStat4Label: ' E2E',
    flagshipStat5Value: "Alfa fechada",
    flagshipStat5Label: "",
    flagshipMoreCta: 'Mais sobre o Chatter →',
    flagshipAllProjects: 'Todos os projetos →',

    aboutKicker: 'Com quem você vai trabalhar',
    aboutHeading: 'Oi, eu sou o Alexandru',
    aboutBody: "Comecei por escrever sobre implementações e infraestrutura. Com o Chatter, aprendi mais sobre clientes nativos e redes. Gosto de começar por um erro que consigo reproduzir.",

    faqKicker: 'Perguntas',
    faqHeading: 'Antes de agendar uma conversa',
    faq1Q: 'O que um consultor DevOps faz de verdade pelo meu time?',
    faq1A:
      'Encontro o que está lento, caro ou frágil na sua infraestrutura e conserto — e deixo tudo montado para o seu próprio time tocar depois que eu sair. O objetivo é me tornar desnecessário, não prender você a mim.',
    faq2Q: 'Migrar para a nuvem vai causar downtime?',
    faq2A:
      'Nada de fim de semana de big bang assustador. Movemos uma peça de cada vez, mantemos a produção rodando o tempo todo e revertemos assim que algo parece errado. A maioria das migrações termina sem os usuários perceberem.',
    faq3Q: 'Eu realmente preciso de Kubernetes?',
    faq3A:
      'Sinceramente, muitas vezes não. Se um punhado de contêineres ou serviços gerenciados dá conta, é isso que você recebe. Kubernetes só entra quando sua escala ou complexidade realmente justificam as peças móveis a mais.',
    faq4Q: 'Como você cobra?',
    faq4A:
      'Começa com uma conversa gratuita e uma olhada no seu stack. A partir daí você recebe uma proposta de escopo fechado ou uma diária — você escolhe. Você aprova o plano e o custo antes de qualquer trabalho começar.',
    faq5Q: 'Em quanto tempo podemos começar e você trabalha com meu time atual?',
    faq5A:
      'Normalmente em uma ou duas semanas. Trabalho ao lado dos seus engenheiros, não por cima deles, documento tudo no caminho e faço a passagem para que nada dependa da minha presença.',

    ctaBandHeading: "Em que está a trabalhar?",
    ctaBandBody: "Conte-me onde encontrou dificuldades. Podemos analisar o problema juntos durante meia hora.",

    latestPosts: 'Últimos posts',
    viewAllPosts: 'Ver todos os posts →',
  },
  fr: {
    meta: { title: "Logiciels et infrastructure", description: "Je m’appelle Alexandru. Je travaille sur des infrastructures cloud et je développe en Rust et en Go. Je raconte ici mes essais, mes erreurs et ce que j’ai changé." },
    heroTitle: "Je développe des logiciels et j’entretiens les systèmes qui les font tourner.",
    heroSubhead: "Je travaille sur des infrastructures cloud et je développe en Rust et en Go. Je raconte ici mes essais, mes erreurs et ce que j’ai changé.",
    methodLink: "Ma façon de travailler",
    projectsLink: "Tous les projets",
    selectedWork: "Quelques projets",
    chatterShort: "Messagerie privée",
    kayberShort: "Dactylographie",
    hindsightShort: "Mémoire pour agents IA",
    ctaBookCall: 'Réservez un appel découverte gratuit',

    servicesKicker: 'Ce que je fais',
    servicesHeading: "Comment je peux vous aider",
    serviceCard1Title: 'Coûts &amp; fiabilité',
    serviceCard1Body:
      "Repérer les postes qui vident discrètement votre budget et les supprimer — right-sizing, autoscaling, bin-packing, fin des ressources inutilisées — puis rendre les déploiements assez ennuyeux pour que personne ne soit réveillé à 3h du matin. L'ennuyeux bat l'astucieux.",
    serviceCard2Title: 'Kubernetes',
    serviceCard2Body:
      "Kubernetes — mais seulement si vous en avez vraiment besoin. Configuré pour grandir quand le trafic explose et se réduire (facture comprise) quand ce n'est pas le cas, sans les milliers de lignes de YAML que personne ne comprend.",
    serviceCard3Title: 'Migration cloud',
    serviceCard3Body:
      "Passez à AWS ou GCP sans week-end big-bang stressant. On déplace ce qui vaut la peine de l'être, on laisse le reste et on garde tout en marche pendant l'opération.",
    serviceCard4Title: 'CI/CD &amp; IaC',
    serviceCard4Body:
      "Faites de chaque mise en production un non-événement : vous poussez, ça se déploie, tout le monde passe à autre chose. Toute la configuration vit dans Terraform — relue, versionnée et reconstructible de zéro.",
    roadEndText:
      "Où cela mène : une infrastructure à laquelle vous pouvez arrêter de penser — pour que votre équipe reprenne la construction du produit, au lieu de veiller sur des serveurs.",
    servicesMoreLead: "Au-delà de l'ops, je peux aussi ",
    servicesMoreArchitecture: 'relire des architectures',
    servicesMoreAudit: ' auditer des applications conçues par IA',
    servicesMoreIdea: " mener des idées jusqu'en production",
    servicesMoreAll: 'Voir tous les services →',

    processKicker: 'Comment ça marche',
    processHeading: 'Du premier appel à la production',
    step1Title: 'Audit',
    step1Body:
      "Un appel gratuit et un coup d'œil à votre stack. Je repère les gains rapides et les vrais risques — sans jargon, sans vente forcée.",
    step2Title: 'Plan',
    step2Body:
      'Une feuille de route claire et priorisée, avec effort, coût et impact attendu. Vous décidez de ce qui est fait et quand.',
    step3Title: 'Livrer',
    step3Body:
      'Je mets en œuvre aux côtés de votre équipe, je documente tout et je vous laisse capable de le faire tourner sans moi.',

    flagshipKicker: 'Projet perso, vrais enjeux',
    flagshipHeading: 'Je construis en solo une messagerie chiffrée de bout en bout',
    flagshipLead:
      "Une messagerie du quotidien : échanges privés chiffrés, appels vocaux et protection optionnelle des métadonnées par Shield, routage onion Tor et boîtes anonymes. Rust et Slint partagent le cœur et l’interface entre les builds. Go, Protobuf/Connect RPC, HTTP/3/QUIC, PostgreSQL, Redis et Temporal assurent le service. Android et Linux sont les priorités actuelles.",
    flagshipStat1Value: '1',
    flagshipStat1Label: ' base de code',
    flagshipStat2Value: 'Go',
    flagshipStat2Label: ' backend',
    flagshipStat3Value: 'Rust',
    flagshipStat3Label: ' client',
    flagshipStat4Value: 'Signal',
    flagshipStat4Label: ' E2E',
    flagshipStat5Value: "Alpha fermée",
    flagshipStat5Label: "",
    flagshipMoreCta: 'En savoir plus sur Chatter →',
    flagshipAllProjects: 'Tous les projets →',

    aboutKicker: 'Avec qui vous travailleriez',
    aboutHeading: 'Bonjour, je suis Alexandru',
    aboutBody: "J’ai commencé par écrire sur les déploiements et l’infrastructure. Chatter m’a amené à explorer les clients natifs et les réseaux. J’aime partir d’un bug que je peux reproduire.",

    faqKicker: 'Questions',
    faqHeading: 'Avant de réserver un appel',
    faq1Q: 'Que fait concrètement un consultant DevOps pour mon équipe ?',
    faq1A:
      "Je repère ce qui est lent, coûteux ou fragile dans votre infrastructure et je le corrige — puis je mets tout en place pour que votre propre équipe puisse l'exploiter après mon départ. Le but est de me rendre inutile, pas de vous rendre dépendant de moi.",
    faq2Q: 'La migration vers le cloud va-t-elle provoquer une interruption ?',
    faq2A:
      "Pas de week-end big-bang stressant. On déplace une pièce à la fois, on garde la production en marche tout du long et on revient en arrière dès que quelque chose semble anormal. La plupart des migrations se terminent sans que les utilisateurs s'en aperçoivent.",
    faq3Q: 'Ai-je vraiment besoin de Kubernetes ?',
    faq3A:
      "Honnêtement, souvent non. Si une poignée de conteneurs ou de services managés suffit, c'est ce que vous obtenez. Kubernetes n'entre en jeu que lorsque votre échelle ou votre complexité justifient vraiment les rouages supplémentaires.",
    faq4Q: 'Comment facturez-vous ?',
    faq4A:
      "Tout commence par un appel gratuit et un coup d'œil à votre stack. Ensuite, vous recevez une proposition à périmètre fixe ou un tarif journalier — à vous de choisir. Vous validez le plan et le coût avant que le moindre travail ne commence.",
    faq5Q: 'Sous combien de temps peut-on démarrer, et travaillez-vous avec mon équipe actuelle ?',
    faq5A:
      "En général sous une à deux semaines. Je travaille aux côtés de vos ingénieurs, pas au-dessus d'eux, je documente tout au fur et à mesure et je transmets pour que rien ne dépende de ma présence.",

    ctaBandHeading: "Sur quoi travaillez-vous ?",
    ctaBandBody: "Dites-moi ce qui vous bloque. Prenons une demi-heure pour en discuter.",

    latestPosts: 'Derniers articles',
    viewAllPosts: 'Voir tous les articles →',
  },
  ro: {
    meta: { title: "Software și infrastructură", description: "Sunt Alexandru. Lucrez cu infrastructură cloud și scriu cod în Rust și Go. Aici povestesc ce am încercat, ce n-a mers și ce am schimbat." },
    heroTitle: "Scriu software și am grijă de sistemele pe care rulează.",
    heroSubhead: "Lucrez cu infrastructură cloud și scriu cod în Rust și Go. Aici povestesc ce am încercat, ce n-a mers și ce am schimbat.",
    methodLink: "Cum lucrez",
    projectsLink: "Toate proiectele",
    selectedWork: "Câteva proiecte",
    chatterShort: "Mesagerie privată",
    kayberShort: "Exerciții de tastare",
    hindsightShort: "Memorie pentru agenți AI",
    ctaBookCall: 'Programați o discuție gratuită de evaluare',

    servicesKicker: 'Ce fac',
    servicesHeading: "Cu ce pot ajuta",
    serviceCard1Title: 'Costuri &amp; fiabilitate',
    serviceCard1Body:
      'Găsim liniile de cost care vă golesc discret bugetul și le eliminăm — right-sizing, autoscaling, bin-packing, gata cu resursele nefolosite — apoi facem deploy-urile suficient de plictisitoare încât nimeni să nu fie alertat la 3 dimineața. Plictisitor bate ingenios.',
    serviceCard2Title: 'Kubernetes',
    serviceCard2Body:
      'Kubernetes — dar numai dacă chiar aveți nevoie. Configurat să crească la vârfuri de trafic și să se micșoreze (împreună cu factura) când nu, fără miile de linii de YAML pe care nu le înțelege nimeni.',
    serviceCard3Title: 'Migrare în cloud',
    serviceCard3Body:
      'Ajungeți pe AWS sau GCP fără un weekend riscant de tip big-bang. Mutăm ce merită mutat, lăsăm deoparte ce nu, și menținem totul funcțional în timp ce o facem.',
    serviceCard4Title: 'CI/CD &amp; IaC',
    serviceCard4Body:
      'Transformați lansarea într-un non-eveniment: dați push, se face deploy, toată lumea își vede de treabă. Întreaga configurație trăiește în Terraform — revizuită, versionată și reconstruibilă de la zero.',
    roadEndText:
      'Unde duc toate acestea: o infrastructură la care puteți înceta să vă mai gândiți — astfel încât echipa dumneavoastră să revină la construirea produsului, nu la supravegherea serverelor.',
    servicesMoreLead: 'Dincolo de operațiuni, mai și ',
    servicesMoreArchitecture: 'analizez arhitectura',
    servicesMoreAudit: ' auditez aplicații create cu IA',
    servicesMoreIdea: ' duc idei în producție',
    servicesMoreAll: 'Vedeți toate serviciile →',

    processKicker: 'Cum funcționează',
    processHeading: 'De la prima discuție la producție',
    step1Title: 'Analiză',
    step1Body:
      'O discuție gratuită și o privire asupra stack-ului dumneavoastră. Găsesc câștigurile rapide și riscurile reale — fără jargon, fără vânzări forțate.',
    step2Title: 'Plan',
    step2Body:
      'O foaie de parcurs clară și prioritizată, cu efort, cost și impact estimat. Dumneavoastră decideți ce se face și când.',
    step3Title: 'Livrare',
    step3Body:
      'Implementez alături de echipa dumneavoastră, documentez totul și vă las capabili să o operați fără mine.',

    flagshipKicker: 'Proiect personal, mize reale',
    flagshipHeading: 'Construiesc de unul singur un mesager cu criptare end-to-end',
    flagshipLead:
      "Un mesager pentru fiecare zi: conversații private criptate, apeluri vocale și protecție opțională a metadatelor prin Shield, rutare onion Tor și căsuțe anonime. Rust și Slint partajează nucleul și interfața între build-uri. Go, Protobuf/Connect RPC, HTTP/3/QUIC, PostgreSQL, Redis și Temporal susțin serviciul. Android și Linux sunt prioritățile actuale.",
    flagshipStat1Value: '1',
    flagshipStat1Label: ' bază de cod',
    flagshipStat2Value: 'Go',
    flagshipStat2Label: ' backend',
    flagshipStat3Value: 'Rust',
    flagshipStat3Label: ' client',
    flagshipStat4Value: 'Signal',
    flagshipStat4Label: ' E2E',
    flagshipStat5Value: "Alfa închisă",
    flagshipStat5Label: "",
    flagshipMoreCta: 'Mai multe despre Chatter →',
    flagshipAllProjects: 'Toate proiectele →',

    aboutKicker: 'Cu cine ați lucra',
    aboutHeading: 'Bună, sunt Alexandru',
    aboutBody: "Am început să scriu despre lansări și infrastructură. Lucrând la Chatter, am învățat mai multe despre aplicații native și rețele. Îmi place să pornesc de la o eroare pe care o pot reproduce.",

    faqKicker: 'Întrebări',
    faqHeading: 'Înainte să programați o discuție',
    faq1Q: 'Ce face de fapt un consultant DevOps pentru echipa mea?',
    faq1A:
      'Găsesc ce este lent, scump sau fragil în infrastructura dumneavoastră și repar — apoi configurez totul astfel încât propria echipă să o poată opera după plecarea mea. Scopul este să mă fac inutil, nu să vă leg de mine.',
    faq2Q: 'Migrarea în cloud va cauza downtime?',
    faq2A:
      'Fără weekenduri riscante de tip big-bang. Mutăm câte o piesă pe rând, menținem producția funcțională pe tot parcursul și revenim în momentul în care ceva pare în neregulă. Cele mai multe migrări se încheie fără ca utilizatorii să observe.',
    faq3Q: 'Am cu adevărat nevoie de Kubernetes?',
    faq3A:
      'Sincer, de multe ori nu. Dacă o mână de containere sau servicii gestionate rezolvă problema, exact asta veți primi. Kubernetes intră în joc doar atunci când scara sau complexitatea dumneavoastră justifică într-adevăr piesele suplimentare.',
    faq4Q: 'Cum tarifați?',
    faq4A:
      'Începe cu o discuție gratuită și o privire asupra stack-ului dumneavoastră. De acolo primiți o propunere cu scop fix sau un tarif pe zi — la alegere. Aprobați planul și costul înainte să înceapă orice lucrare.',
    faq5Q: 'Cât de curând putem începe și lucrați cu echipa mea actuală?',
    faq5A:
      'De obicei în una sau două săptămâni. Lucrez alături de inginerii dumneavoastră, nu peste ei, documentez totul pe parcurs și predau totul astfel încât nimic să nu depindă de prezența mea.',

    ctaBandHeading: "La ce lucrați?",
    ctaBandBody: "Spuneți-mi unde v-ați blocat. Putem analiza problema împreună timp de o jumătate de oră.",

    latestPosts: 'Cele mai recente articole',
    viewAllPosts: 'Vedeți toate articolele →',
  },
} as const;

export function getHomeContent(lang: Lang) {
  return { ...home.en, ...home[lang] };
}
