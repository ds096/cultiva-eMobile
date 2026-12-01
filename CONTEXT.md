# cultiva-e — contexto do produto

Revisado em 24/11/2026. Este arquivo registra decisões de produto e pendências; consulte o código e o [guia de aprendizagem](GUIA.md) para verificar implementação e progresso.

Este documento reúne decisões do responsável pelo produto. Requisito aprovado não significa funcionalidade implementada. Consulte o [acordo de trabalho](AGENTS.md), a [trilha de aprendizagem](GUIA.md) e o [guia visual](GUIA-VISUAL.md).

## 1. Propósito, público e aprendizagem

O cultiva-e ajuda o produtor a organizar o planejamento e a execução de atividades por talhão, registrar custos e consultar o histórico mesmo em locais sem conexão, após a preparação necessária para uso offline.

Problemas atendidos:

- Registros dispersos em cadernos, planilhas e mensagens.
- Dificuldade de planejar e acompanhar atividades por talhão.
- Esquecimento de tarefas e execução fora do período previsto.
- Ausência de histórico organizado sobre o que foi feito, quando e com quais custos.
- Dificuldade de consultar e registrar informações sem conexão.

A interface deve favorecer registros rápidos, compreensíveis e com poucos passos. Não exigir informações sem utilidade clara nem transformar o primeiro uso em cadastro extenso. O perfil inicial é o produtor, que acessa apenas os próprios registros. Não incluir cadastro de propriedades ou perfis adicionais nesta versão.

Este é o primeiro aplicativo do responsável. A reconstrução também é uma trilha de aprendizagem: ele escreve o código, o agente orienta e revisa, uma pequena atividade por vez. O tema já foi validado pelo responsável e deve ser preservado.

No início de cada módulo, reunir em uma única apresentação as perguntas de validação e decisões de requisitos identificadas, sem repetir decisões já tomadas. Consolidar as respostas antes de implementar; em módulos em andamento, reunir primeiro as questões que ainda estiverem pendentes. Novas dúvidas identificadas durante a execução podem ser esclarecidas quando surgirem. Não fazer perguntas de fixação ou revisão. O procedimento completo está no [guia de aprendizagem](GUIA.md).

## 2. Decisões técnicas aprovadas

| Tema | Decisão e limite |
| --- | --- |
| Aplicativo | React Native com Expo; plataforma inicial Android. |
| Linguagem | TypeScript com verificação estrita. |
| Navegação | Expo Router; telas em `src/app/`, demais responsabilidades fora dessa pasta. |
| Interface | React Native Paper, tema em `src/theme/theme.ts` e padrões do guia visual. Novas instalações exigem autorização. |
| Etapa local | Perfil por e-mail normalizado, sem senha, sem comprovação de identidade e sem autorização remota. Informar essa limitação no acesso. |
| Persistência local | MMKV aprovado; exige compilação Android própria e não está incluído no Expo Go. A dependência e os repositórios locais estão presentes; validar alterações no Android quando aplicável. |
| Backend | Futuro backend próprio com Node.js, TypeScript e Fastify; responsável pelas validações definitivas e autorização. |
| Banco remoto | MongoDB; modelagem física, índices, driver/ODM e hospedagem pendentes. |
| Autenticação definitiva | Solução consolidada sob controle do backend; solução específica pendente. O perfil local não a substitui. |
| Operação offline integrada | Primeiro acesso conectado; depois persistência local, fotos e sincronização posterior. Esse requisito não será simulado como autenticação na etapa local. |
| Dispositivos | Um celular por produtor como premissa; sem bloqueio de login em outro aparelho. Resolução de edições concorrentes entre vários dispositivos fora do escopo inicial. |
| Sincronização | Entre celular e backend próprio; contratos e tratamento de falhas pendentes. |
| Fotos | Arquivo persistente no celular e armazenamento de objetos no servidor. |
| Revisões | Talhões e lançamentos preservam versões anteriores e exibem a versão atual; planos são uma exceção aprovada, sem histórico de revisões. |
| Números | Decimais no domínio com política comum, strings decimais canônicas no JSON e momento documentado de arredondamento dos totais. Detalhamento pendente. |
| Integrações | Sem APIs de terceiros no escopo inicial; a comunicação com o backend próprio continua necessária. |

A sequência aprovada é construir o fluxo local primeiro e depois autenticação, backend e sincronização. Contratos locais devem separar interface, regras e armazenamento para permitir essa evolução, sem afirmar que a integração já existe.

## 3. Funcionalidades obrigatórias e jornada

São obrigatórios: acesso, gestão de talhões, planos de manejo, importação e gestão de atividades, cadastro de insumos, lançamento único, histórico e edição de lançamentos, fotos, operação offline, sincronização, calendário e lembretes.

Jornada da versão integrada:

1. O produtor realiza o primeiro acesso conectado, com autenticação definitiva.
2. Encontra talhões e planos vazios, com orientação para criar seus próprios cadastros.
3. Cadastra um talhão e cria um plano com atividades e datas previstas.
4. Importa o plano para um ou mais talhões ou cria atividades diretamente no talhão.
5. Consulta o planejamento e o calendário, identifica atividades em aberto ou atrasadas e faz ajustes permitidos. Recebe lembretes conforme suas preferências.
6. Cadastra insumos antes de selecioná-los em um lançamento, quando houver uso de insumos.
7. Registra a execução em lançamento único, com custos, insumos, observações e fotos aplicáveis.
8. Consulta o histórico e os detalhes e pode editar o lançamento.
9. Sem conexão, os registros ficam persistidos localmente e indicados como pendentes até serem aceitos pelo backend. Fotos podem ter envio pendente separado.

Na etapa de aprendizagem local, o primeiro passo é selecionar um perfil por e-mail. Não apresentar essa seleção como autenticação, nem exibir confirmação de sincronização sem backend. Não inserir dados fictícios em perfis reais.

## 4. Regras de negócio

### Talhões e acesso

- Ao selecionar ou restaurar o perfil local, abrir Calendário se houver talhões cadastrados; caso contrário, abrir Talhões. Após salvar o primeiro talhão, abrir Planos de manejo. Nos demais cadastros, retornar a Talhões. O cadastro exibe somente avisos de erro.
- Permitir cadastrar, consultar e editar talhões.
- Cada produtor acessa apenas os próprios registros, fotos e revisões na versão autenticada. Separação local por e-mail não equivale a uma barreira de segurança.
- Talhão: nome, área em hectares e ao menos uma cultura com quantidade são obrigatórios; ano de plantio e localização são opcionais. A área aceita decimais com vírgula ou ponto na interface, deve ser finita e positiva e não tem limite fixo de casas decimais nem arredondamento automático.
- Preservar revisões dos talhões e apresentar a versão atual; edição e apresentação do histórico ainda precisam ser implementadas.

#### Contrato local de talhão — conferido em 12/11/2026

- **Identidade e dados:** `Plot` contém `id`, `profileEmail` e `revisions`; cada `PlotRevision` tem `version`, `savedAt` e `data` (`PlotInput`). Os dados são nome, área, lista de culturas, ano de plantio e localização opcionais. Cada cultura tem nome e quantidade de plantas; localização reúne latitude e longitude em graus decimais.
- **Validação implementada:** nomes de talhão e cultura são obrigatórios após remover espaços externos; área numérica finita e positiva, sem limite fixo de casas ou arredondamento explícito; ao menos uma cultura, com quantidade inteira positiva. Ano, quando informado, deve ser inteiro seguro positivo, sem proibição de ano futuro. Latitude e longitude, quando presentes, devem ser finitas e estar entre -90 e 90 e entre -180 e 180, inclusive; zero é válido.
- **Interface atual:** o cadastro identifica área em hectares e converte vírgula ou ponto para número. A representação usa `number` do JavaScript, sujeita à precisão numérica; não é uma string decimal canônica. O formulário não oferece localização. A política decimal geral e eventual migração continuam pendentes.
- **Revisões:** a criação gera versão 1, instante ISO e dados normalizados; a revisão atual é o último item da lista, sem ordenação. A leitura exige histórico não vazio, versão inteira segura positiva e data interpretável, mas não verifica sequência das versões nem formato específico do instante. Não há operação de edição ou criação de novas revisões no repositório.
- **Persistência:** MMKV `cultiva-e-talhoes`, chave `plots:` seguida do e-mail normalizado e codificado; documento JSON `{ schemaVersion: 1, plots: [...] }`. `list`, `findById` e `create` estão implementados; criação usa UUID e grava a lista do perfil. A leitura valida estrutura e regras de todas as revisões, preservando os textos armazenados; JSON inválido, versão desconhecida e dados inválidos geram erro. Ausência da chave resulta em lista vazia. O código atual substitui um array legado por documento vazio para aquele perfil, conforme comentário de descarte autorizado; isso é comportamento existente, não uma regra geral para formatos futuros. Novas mudanças de formato exigem migração e tratamento de erro explícitos.

### Planos e atividades

- Planos são criados pelo produtor; não existem planos padrão fornecidos pelo sistema.
- O plano pode estar vazio, tem nome e descrição opcional e não mantém revisões. A lista mostra o plano mais recente primeiro. O cadastro reúne plano e atividades em uma tela com uma gravação.
- Cada atividade usa uma das oito categorias de `activity.ts`, observações opcionais e uma data única `plannedDate`. A data é opcional no modelo e obrigatória ao planejar ou importar no talhão. A representação local codifica o dia em meia-noite UTC, como `2026-11-25T00:00:00.000Z`. Prioridade continua fora do escopo.
- Excluir um modelo após confirmação não altera cópias já importadas. Um plano pode ser usado em vários talhões. Cada importação tem um destino e registra a origem da cópia.
- Na importação, o campo preenchido pela origem aparece primeiro. Os dois selects permitem edição. Confirmar exige uma data para cada atividade selecionada. Após a gravação, o Calendário abre no primeiro dia importado e mostra a quantidade e o talhão.
- A edição e a exclusão de atividades planejadas, inclusive importadas, seguem previstas.
- Uma atividade pendente fica em aberto durante o dia previsto e aparece como atrasada a partir do dia local seguinte. Um lançamento a conclui. Cancelar após confirmação preserva a atividade, impede lançamento e a remove das listas de planejamento e do calendário.
- O seletor compartilhado abre ao tocar no campo e permite navegar por mês e ano. Em espaços estreitos ou com fonte ampliada, os dias do mês aparecem em uma lista visual.
- Os documentos locais de planos usam a versão 3 e os de atividades usam a versão 6, nas mesmas chaves por perfil. A leitura dos formatos anteriores usa a data inicial como data única, preserva os campos antigos e usa a categoria Outros se não houver categoria registrada. Lançamentos anteriores não recebem custos inventados; a próxima gravação conserva seus dados no formato atual.
- Datas planejadas e de execução são datas de calendário; instantes de auditoria e sincronização são conceitos separados para evitar mudança de dia por fuso horário.
- A regra para excluir atividade que possui lançamento está pendente. Não apagar lançamento ou histórico em cascata.
- Repetir tecnicamente uma importação não pode duplicar atividades. Nova importação intencional deve ser distinguida de reenvio.

### Lançamentos

- Uma atividade admite somente um lançamento, inclusive com duplo toque, reenvios ou requisições simultâneas do mesmo celular. Registrar a execução conclui a atividade.
- No fluxo local, data de execução até hoje, custo de mão de obra e insumos opcionais. O formulário de lançamento não solicita observações; observações de lançamentos anteriores são preservadas. Talhão e categoria são somente leitura ao lançar uma atividade planejada e selecionáveis no lançamento avulso. Fotos são previstas para etapa posterior.
- Nem todo lançamento utiliza insumos, fotos ou gastos. Não tornar todos os campos obrigatórios sem regra definida.
- O formulário pode ser ajustado antes de salvar. Eventual rascunho não é lançamento salvo e não está automaticamente incluído no escopo.
- O produtor pode editar lançamentos locais pelo histórico. A versão anterior e as observações são preservadas. Ao salvar, os insumos usados são recalculados com os dados atuais da aquisição, inclusive se estiverem esgotados; um insumo ausente mantém os dados registrados. Alteração de unidade exige confirmação da quantidade. A categoria de atividade planejada permanece vinculada ao planejamento.
- Consultar detalhes pelo histórico do talhão. Preservar conteúdo original e auditoria de criação e sincronização. O histórico local exibe realizadas e canceladas, por data de execução ou cancelamento, da mais recente à mais antiga; dados sem data ficam ao final. Cancelamentos novos registram o dia local; antigos permanecem sem data. Uma execução posterior à data prevista é apresentada como realizada em atraso.
- Atualizar estado de envio ou associar resultado do upload de foto já prevista não altera os dados de negócio. Reenvio técnico mantém o conteúdo original.
- O tratamento de lançamento rejeitado pelo backend e a sincronização de revisões permanecem pendentes.

### Insumos, quantidades e custos

- Cadastrar identificação, quantidade, unidade de medida e custo total da aquisição. Cada nova aquisição é um novo cadastro.
- Não implementar baixa automática, saldo disponível ou bloqueio por estoque calculado.
- A data da compra aceita datas futuras. Registros anteriores sem essa informação exibem “Data de compra não informada”; observações antigas são preservadas.
- O produtor pode marcar manualmente o insumo como esgotado ou disponível; enquanto esgotado, ele deixa de estar disponível para novas utilizações.
- Manter insumos esgotados e seus valores nos lançamentos anteriores, sem modificar o histórico.
- Quantidade cadastrada maior que zero; quantidades utilizadas não negativas; custos não negativos; unidades compatíveis.
- Cadastro local de aquisição: nome e data da compra obrigatórios para novos cadastros, unidades `kg`, `g`, `L`, `mL` e `un.`, quantidade e custo total como strings decimais com até duas casas, normalizadas com ponto. A interface permite cadastrar, listar e alterar a situação após confirmação; o repositório preserva seus dados por perfil.
- Não presumir conversão automática entre unidades incompatíveis.
- No lançamento, usar a unidade cadastrada e quantidade não negativa com até duas casas; quantidade deixada em branco é registrada como zero. O custo proporcional de cada aquisição é arredondado para centavos, metade para cima; a soma desses valores com mão de obra opcional forma o total. Mão de obra não informada permanece distinta de valor informado. Cada lançamento preserva os dados e valores usados, sem baixa de estoque.

### Calendário e lembretes

- A etapa local oferece consulta do planejamento no calendário e notificações locais.
- O calendário mostra apenas pendências: primeiro as do dia selecionado sob o título “Atividades do dia”, somente quando existirem, depois as demais atividades do mês e os atrasos de outros meses. Sem dia selecionado, mostra os dois últimos grupos. Em cada grupo, ordenar por data prevista, talhão e categoria; atividades futuras de outros meses aparecem ao navegar até eles. Informar quando toda a lista estiver sem pendências. O marcador de uma data indica a presença de pendência. Concluídas e canceladas não aparecem na agenda.
- O produtor pode ativar notificações e escolher entre avisar todas as pendências ou apenas as marcadas individualmente. O planejamento avulso oferece a marcação, inicialmente ligada; importações copiam a marcação do plano. Atividades antigas sem preferência não são avisadas no modo individual.
- Lembretes locais ocorrem às 8h do dia previsto e a cada quatro dias de atraso, enquanto a atividade estiver pendente. A agenda cobre os próximos 30 dias e é renovada ao abrir ou retomar o app. O primeiro lembrete elegível é enviado ao ativar após o horário. A entrega está sujeita às regras do Android.
- Ao sair do perfil, os lembretes agendados são suspensos e voltam a ser reconciliados ao selecionar o perfil. Tocar no aviso abre o calendário na data prevista.
- Tratar ausência ou revogação de permissão e falhas de agendamento sem impedir salvar os registros. O comportamento específico será acordado no módulo.
- Não concluir, alterar ou excluir atividades apenas porque um lembrete foi exibido.

## 5. Experiência e qualidade

Interface em português, simples para uso no campo, com tons verdes, fundos claros e tipografia legível. Usar os tokens aprovados; não substituir a paleta pela padrão da biblioteca. Manter áreas de toque confortáveis, termos consistentes, suporte a teclado, telas estreitas e fontes ampliadas.

Cada funcionalidade deve contemplar os estados aplicáveis: carregamento, vazio, erro, validação, salvamento local, sincronização pendente e rejeição. Situação da atividade e estado de envio são informações diferentes. Distinguir falha de conexão de rejeição pelo servidor, e registro aceito de foto ainda pendente.

## 6. Implementação e progresso

O repositório contém rotas em `src/app/`, domínio de talhões, contexto de perfil e repositórios locais. O repositório de talhões possui leitura, consulta por ID e criação com revisão inicial. A existência do código não comprova que o fluxo completo tenha sido testado em aparelho ou concluído.

O [GUIA.md](GUIA.md) organiza os módulos e registra o histórico de aprendizagem. Seus registros datados são retratos das atividades, não necessariamente do estado atual. Antes de afirmar que uma etapa está concluída, confira os critérios, o código e as verificações relevantes junto ao responsável.

## 7. Decisões pendentes e momento de definição

| Pendência | Definir antes de |
| --- | --- |
| Campos adicionais de insumos | Definir antes de ampliar os formulários e funcionalidades de insumos. |
| Política decimal geral além dos custos locais acordados | Implementar outros cálculos e contratos remotos. |
| Exclusão de atividade com lançamento | Disponibilizar essa operação. |
| Limites e política de arquivos e fotos | Implementar captura e persistência de fotos. |
| Autenticação, sessão remota, segurança e autorização | Implementar acesso remoto e APIs. |
| Modelagem, índices, driver/ODM e hospedagem MongoDB | Implementar persistência do backend. |
| Contratos de sincronização e transição do perfil local para conta real | Enviar dados locais ao backend; não associar dados automaticamente apenas por coincidência de e-mail. |
| Lançamento incorreto ou rejeitado e revisões rejeitadas | Liberar os respectivos fluxos de tratamento. |

## 8. Histórico de alterações

- **12/11/2026:** registrada a orientação de reunir no início de cada módulo as perguntas de validação e decisões de requisitos, com tratamento para módulos em andamento e dúvidas novas.
- **12/11/2026:** consolidados o contrato local de talhão conferido no código e as decisões do módulo 6.1, com implementação e pendências diferenciadas; planos foram registrados como exceção à regra geral anterior de revisões.
