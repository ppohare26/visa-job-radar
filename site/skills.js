// Shared skill dictionary: used by the daily scanner (Node) and the website (browser).
// Each entry: canonical name, regex source, regex flags, and the role families it signals.

export const SKILLS = [
  // Languages
  ["Go", "\\b(Golang|Go)\\b(?![- ]to\\b)", "", ["backend", "devops"]],
  ["Java", "\\bJava\\b(?!Script)", "i", ["backend"]],
  ["Kotlin", "\\bKotlin\\b", "i", ["backend", "mobile"]],
  ["Scala", "\\bScala\\b", "i", ["backend", "data"]],
  ["Python", "\\bPython\\b", "i", ["backend", "data", "ml"]],
  ["JavaScript", "\\bJavaScript\\b|\\bES6\\b", "i", ["frontend"]],
  ["TypeScript", "\\bTypeScript\\b", "i", ["frontend", "backend"]],
  ["Node.js", "\\bNode\\.?js\\b", "i", ["backend"]],
  ["Ruby", "\\bRuby\\b", "i", ["backend"]],
  ["Rails", "\\bRails\\b|Ruby on Rails", "i", ["backend"]],
  ["PHP", "\\bPHP\\b", "i", ["backend"]],
  ["C#", "C#|\\.NET\\b|\\bdotnet\\b", "i", ["backend"]],
  ["C++", "C\\+\\+", "i", ["backend", "embedded"]],
  ["C", "\\bC\\b(?![+#])(?= (programming|language|and C\\+\\+)|,? C\\+\\+)", "", ["embedded"]],
  ["Rust", "\\bRust\\b", "", ["backend", "embedded"]],
  ["Swift", "\\bSwift(UI)?\\b", "", ["mobile"]],
  ["Objective-C", "Objective-?C", "i", ["mobile"]],
  ["Elixir", "\\bElixir\\b", "i", ["backend"]],
  ["Haskell", "\\bHaskell\\b", "i", ["backend"]],
  ["SQL", "\\bSQL\\b", "i", ["data", "backend"]],
  ["R", "\\bR (programming|language)\\b|\\bRStudio\\b|\\btidyverse\\b|\\bggplot2?\\b", "i", ["data"]],
  ["Bash", "\\bBash\\b|shell scripting", "i", ["devops"]],
  ["Solidity", "\\bSolidity\\b", "i", ["backend"]],
  ["Dart", "\\bDart\\b|\\bFlutter\\b", "i", ["mobile"]],

  // Frontend
  ["React", "\\bReact(\\.js|JS)?\\b(?! Native)", "i", ["frontend"]],
  ["React Native", "React Native", "i", ["mobile"]],
  ["Angular", "\\bAngular(JS)?\\b", "i", ["frontend"]],
  ["Vue", "\\bVue(\\.js)?\\b", "i", ["frontend"]],
  ["Next.js", "\\bNext\\.?js\\b", "i", ["frontend"]],
  ["HTML/CSS", "\\bHTML5?\\b|\\bCSS3?\\b", "i", ["frontend"]],
  ["GraphQL", "\\bGraphQL\\b", "i", ["backend", "frontend"]],
  ["Android", "\\bAndroid\\b", "i", ["mobile"]],
  ["iOS", "\\biOS\\b", "", ["mobile"]],

  // Backend frameworks & APIs
  ["Spring", "\\bSpring( Boot)?\\b", "", ["backend"]],
  ["Django", "\\bDjango\\b", "i", ["backend"]],
  ["Flask", "\\bFlask\\b", "i", ["backend"]],
  ["FastAPI", "\\bFastAPI\\b", "i", ["backend"]],
  ["Express", "\\bExpress(\\.js|JS)?\\b(?= |,|\\.|\\))", "", ["backend"]],
  ["gRPC", "\\bgRPC\\b|\\bprotobuf\\b|Protocol Buffers", "i", ["backend"]],
  ["REST APIs", "\\bREST(ful)?\\b", "", ["backend"]],
  ["Microservices", "\\bmicro-?services?\\b", "i", ["backend"]],
  ["Distributed systems", "distributed systems?", "i", ["backend"]],
  ["Event-driven", "event[- ]driven|event sourcing", "i", ["backend"]],
  ["Concurrency", "\\bconcurren(cy|t)\\b|\\bmulti-?threading\\b", "i", ["backend"]],

  // Data stores & streaming
  ["Kafka", "\\bKafka\\b", "i", ["backend", "data"]],
  ["RabbitMQ", "\\bRabbitMQ\\b", "i", ["backend"]],
  ["Redis", "\\bRedis\\b", "i", ["backend"]],
  ["PostgreSQL", "\\bPostgres(QL)?\\b", "i", ["backend", "data"]],
  ["MySQL", "\\bMySQL\\b", "i", ["backend"]],
  ["MongoDB", "\\bMongo(DB)?\\b", "i", ["backend"]],
  ["Cassandra", "\\bCassandra\\b", "i", ["backend", "data"]],
  ["DynamoDB", "\\bDynamoDB\\b", "i", ["backend"]],
  ["Elasticsearch", "\\bElastic ?search\\b|\\bELK\\b|\\bOpenSearch\\b|\\bKibana\\b", "i", ["backend", "data"]],
  ["Spark", "\\b(Apache )?Spark\\b|\\bPySpark\\b", "", ["data"]],
  ["Flink", "\\bFlink\\b", "i", ["data"]],
  ["Airflow", "\\bAirflow\\b", "i", ["data"]],
  ["dbt", "\\bdbt\\b", "", ["data"]],
  ["Snowflake", "\\bSnowflake\\b", "", ["data"]],
  ["BigQuery", "\\bBigQuery\\b", "i", ["data"]],
  ["Hadoop", "\\bHadoop\\b|\\bHive\\b", "", ["data"]],
  ["ETL", "\\bETL\\b|\\bELT\\b|data pipelines?", "i", ["data"]],

  // Cloud & infra
  ["AWS", "\\bAWS\\b|Amazon Web Services", "", ["devops", "backend"]],
  ["GCP", "\\bGCP\\b|Google Cloud", "", ["devops", "backend"]],
  ["Azure", "\\bAzure\\b", "", ["devops", "backend"]],
  ["Kubernetes", "\\bKubernetes\\b|\\bK8s\\b|\\bEKS\\b|\\bGKE\\b|\\bAKS\\b|\\bOpenShift\\b", "i", ["devops", "backend"]],
  ["Docker", "\\bDocker\\b|\\bcontainers?\\b", "i", ["devops", "backend"]],
  ["Terraform", "\\bTerraform\\b|infrastructure as code|\\bIaC\\b", "i", ["devops"]],
  ["CI/CD", "\\bCI/?CD\\b|continuous (integration|delivery|deployment)|\\bJenkins\\b|GitHub Actions", "i", ["devops"]],
  ["Linux", "\\bLinux\\b|\\bUnix\\b", "i", ["devops", "backend"]],
  ["Observability", "\\bobservability\\b|\\bPrometheus\\b|\\bGrafana\\b|\\bDatadog\\b|\\bSplunk\\b|OpenTelemetry", "i", ["devops"]],
  ["SRE", "\\bSRE\\b|site reliability", "i", ["devops"]],
  ["Networking", "\\bTCP/IP\\b|\\bnetworking\\b|\\bDNS\\b|\\bBGP\\b", "i", ["devops"]],

  // ML / AI
  ["Machine learning", "machine learning|\\bML\\b", "", ["ml", "data"]],
  ["Deep learning", "deep learning|neural networks?", "i", ["ml"]],
  ["PyTorch", "\\bPyTorch\\b", "i", ["ml"]],
  ["TensorFlow", "\\bTensorFlow\\b|\\bKeras\\b", "i", ["ml"]],
  ["LLMs", "\\bLLMs?\\b|large language models?|\\bGPT\\b|generative AI|\\bGenAI\\b", "i", ["ml", "backend"]],
  ["RAG", "\\bRAG\\b|retrieval[- ]augmented", "", ["ml"]],
  ["AI agents", "\\bagentic\\b|\\bAI agents?\\b|LLM orchestration", "i", ["ml", "backend"]],
  ["NLP", "\\bNLP\\b|natural language processing", "i", ["ml"]],
  ["Computer vision", "computer vision", "i", ["ml"]],
  ["Statistics", "\\bstatistic(s|al)\\b|A/B test", "i", ["data"]],
  ["pandas", "\\bpandas\\b|\\bNumPy\\b|scikit-learn|\\bsklearn\\b", "i", ["data", "ml"]],
  ["Tableau/Power BI", "\\bTableau\\b|Power ?BI|\\bLooker\\b", "i", ["data"]],

  // Security
  ["Security", "application security|\\bAppSec\\b|threat model|penetration test|\\bOWASP\\b|\\bSIEM\\b|vulnerabilit(y|ies)", "i", ["security"]],
  ["Cryptography", "cryptograph(y|ic)|\\bencryption\\b|\\bAES\\b|\\bRSA\\b|\\bPKI\\b", "i", ["security", "backend"]],
  ["IAM/Auth", "\\bOAuth\\b|\\bOIDC\\b|\\bSAML\\b|identity and access|\\bIAM\\b", "i", ["security", "backend"]],

  // QA
  ["Test automation", "test automation|\\bSelenium\\b|\\bCypress\\b|\\bPlaywright\\b|\\bSDET\\b", "i", ["qa"]],

  // Embedded
  ["Embedded", "\\bembedded\\b|\\bfirmware\\b|\\bRTOS\\b|microcontroller", "i", ["embedded"]],

  // Domains
  ["Payments", "\\bpayments?\\b|card network|\\bacquiring\\b|\\bremittance\\b", "i", []],
  ["Fraud/Risk", "\\bfraud\\b|\\bfinancial crime\\b|\\banti-money laundering\\b|\\bAML\\b|\\bKYC\\b|risk (scoring|platform|engine)", "i", []],
  ["Fintech/Banking", "\\bfintech\\b|\\bbanking\\b|\\bledger\\b|\\bCBDC\\b|core banking|\\btrading\\b", "i", []],
  ["Crypto/Web3", "\\bblockchain\\b|\\bcrypto(currency)?\\b|\\bweb3\\b|\\bDeFi\\b", "i", []],
  ["Streaming/Media", "\\b(video|music|audio|media) streaming\\b|\\bstreaming (service|platform|media)\\b|\\bOTT\\b|\\bVOD\\b", "i", []],
  ["E-commerce", "e-?commerce|\\bmarketplace\\b|\\bcheckout\\b", "i", []],
  ["Healthcare", "\\bhealthcare (industry|technology|tech|providers?|systems?|data|platforms?|compan(y|ies)|organi[sz]ations?|space|sector|customers?|payers?)\\b|\\bhealth ?tech\\b|\\bdigital health\\b|\\bclinical\\b|\\bEHR\\b|\\bHIPAA\\b", "i", []],
];

export const FAMILIES = {
  backend: "Backend",
  frontend: "Frontend",
  fullstack: "Full-stack",
  mobile: "Mobile",
  data: "Data",
  ml: "ML / AI",
  devops: "DevOps / SRE / Platform",
  security: "Security",
  qa: "QA / Test",
  embedded: "Embedded",
};

const compiled = SKILLS.map(([name, src, flags, fams]) => ({ name, re: new RegExp(src, flags), fams }));

/** Canonical skills found in a piece of text. */
export function findSkills(text) {
  const out = [];
  for (const s of compiled) if (s.re.test(text)) out.push(s.name);
  return out;
}

/** Role family signalled by a job title. */
export function titleFamily(title) {
  const t = title.toLowerCase();
  if (/full[\s-]?stack/.test(t)) return "fullstack";
  // An explicit "Backend …" title wins over the team name ("Backend Engineer, Identity", "… ML Platform").
  if (/back[\s-]?end/.test(t)) return "backend";
  if (/machine learning|\bml\b|\bai\b|research (engineer|scientist)|applied scientist|\bllm|nlp|computer vision/.test(t)) return "ml";
  if (/data (engineer|platform|infrastructure)|analytics engineer|data scientist|data analyst|\betl\b|business intelligence|\bbi\b/.test(t)) return "data";
  // "Security Engineer, Infrastructure Security" is a security role, so security is checked before infrastructure.
  if (/\bsecurity\b|appsec|detection|threat|\bidentity\b|cryptograph/.test(t)) return "security";
  if (/\bsre\b|site reliability|devops|platform|infrastructure|cloud|kubernetes|reliability|production engineer|systems engineer|network/.test(t)) return "devops";
  if (/\bios\b|android|mobile|react native|flutter/.test(t)) return "mobile";
  if (/front[\s-]?end|\bui\b|web engineer|design engineer/.test(t)) return "frontend";
  if (/\bqa\b|quality|test|sdet/.test(t)) return "qa";
  if (/embedded|firmware|hardware|fpga|asic/.test(t)) return "embedded";
  if (/back[\s-]?end|server|api|payments|ledger|distributed|software|developer|engineer/.test(t)) return "backend";
  return "backend";
}

/** Seniority level from a job title. */
export function titleLevel(title) {
  const t = title.toLowerCase();
  if (/\bintern(ship)?\b|apprentice|working student|graduate|new grad/.test(t)) return "intern";
  if (/\b(engineering )?manager\b|\bdirector\b|\bhead of\b|\bvp\b/.test(t)) return "manager";
  if (/\bprincipal\b|distinguished|\bfellow\b/.test(t)) return "principal";
  if (/\bstaff\b|\blead\b|\barchitect\b/.test(t)) return "staff";
  if (/\bsenior\b|\bsr\.?\b|\biii\b|\biv\b|level 3|level 4|\bl5\b/.test(t)) return "senior";
  if (/\bjunior\b|\bjr\.?\b|\bassociate\b|\bentry\b|\bi\b$|\b(engineer|developer) i\b/.test(t)) return "junior";
  return "mid";
}
