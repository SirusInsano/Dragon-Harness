# Dragon Harness

## Baixar o Dragon Harness 1.6.5

| Sistema | Download |
| --- | --- |
| Windows x64 | [Windows ZIP](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Full-Windows-x64.zip) |
| macOS com chip Apple | [Mac Apple Silicon ZIP](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Full-Mac-Apple-Silicon.zip) |
| macOS com processador Intel | [Mac Intel ZIP](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Full-Mac-Intel.zip) |
| Android 9 ou superior | [APK 1.6.0 para celular](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Android.apk) |
[Notas da versão](https://github.com/SirusInsano/Dragon-Harness/releases/latest) · [Verificar SHA-256](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/SHA256SUMS.txt)

Windows e macOS executam o agente localmente. O Android controla um computador pareado com o Dragon aberto. Os downloads são distribuídos sem contas pessoais, históricos, modelos de chat pré-configurados ou chaves de modelos. Este repositório também contém código de versões anteriores dos clientes.

**Atualização no computador** — A partir da 1.6.5, o Dragon consulta o GitHub e baixa novas versões automaticamente durante o uso. Ele confere a assinatura do manifesto e o SHA-256 do pacote. Quando o indicador ao lado do perfil mostrar que a atualização está pronta, saia do Dragon e abra de novo. Mantenha o nome original da pasta ou do aplicativo.

**Mac com o aviso de versão de desenvolvimento** — As versões antigas com esse erro precisam de uma primeira atualização manual. Baixe o ZIP do seu Mac, saia com ⌘Q e substitua apenas o aplicativo em Aplicativos. Preserve a pasta de dados.

**Antes de instalar** — O Mac usa assinatura ad hoc, sem notarização da Apple. O Windows não tem assinatura comercial. O sistema pode bloquear a abertura. Testamos a abertura com perfil novo no Windows e em um Mac Intel. No Apple Silicon, verificamos a assinatura do pacote. O Dragon abre diretamente no chat normal com a barra lateral e o histórico. O chat completo ainda pode levar mais de oito segundos. No Mac, um perfil existente pode pedir acesso às Chaves do sistema.

**Dragon Live** — No menu de voz, use Live normal ou escolha Live avatar para configurar um retrato local. A versão de desktop vem sem personagem e sem o painel experimental Agentes.

## Agente para Windows e macOS

O agente, o histórico local, os projetos, o terminal e as ferramentas rodam em cada computador. Você pode desligar o outro PC. A conexão com a internet continua necessária para serviços como os modelos em nuvem e a sincronização.

### Primeira abertura

1. No **Windows**, extraia o ZIP e abra Dragon Harness.exe dentro da pasta extraída. No **Mac**, descompacte e arraste Dragon Harness para Aplicativos. Se já instalou o programa, feche-o e substitua a pasta completa do aplicativo. Preserve a pasta de dados.
2. **Modelos** — use o cofre descrito abaixo ou abra Configurações → Modelos para cadastrar provedores. A versão começa sem modelos de chat pré-configurados. Selecione Adicionar provedor de modelo e escolha um provedor do catálogo ou uma API personalizada. Para Antigravity, instale a CLI oficial `agy` na máquina e entre na sua conta. O catálogo depende do plano e das permissões de cada provedor.
3. **Histórico opcional** — em Aplicativo → Conta e sincronização, entre com a mesma conta nos dois computadores e clique em **Ativar sincronização automática** em cada um. No computador que contém as conversas antigas, marque a opção de incluí-las para trazer o histórico anterior. Para abrir o mesmo projeto, leve os arquivos dele ao outro computador separadamente.
4. **Celular** — abra [as instruções de conexão](#conexão). A versão 1.6.5 inclui o módulo de pareamento.

### Sincronizar modelos entre computadores

Em **Aplicativo → Conta e sincronização → Modelos e configurações**, entre com a mesma conta nos computadores. O cofre é opcional e independente do histórico.

1. No computador já configurado, escolha **Criar cofre e enviar deste computador**. Crie uma senha exclusiva de pelo menos 16 caracteres. Guarde-a em lugar seguro. Confira a lista de provedores e confirme.
2. No outro PC ou Mac, escolha **Receber do cofre**, digite a senha do cofre e confirme. Reabra o Dragon para aplicar os modelos recebidos. O computador de origem pode ficar desligado após o envio.
3. Enquanto o Dragon estiver aberto, a origem envia as mudanças e os outros computadores verificam as atualizações a cada dois minutos. Use **Sincronizar modelos agora** para antecipar a verificação. Se houver alterações conflitantes ou um novo provedor, revise os valores. Use **Desativar neste computador** e reconecte no sentido desejado. **Substituir cofre** usa as configurações desta máquina como nova referência.

O cofre usa criptografia local antes do envio. A senha do cofre não é recuperável. Ele leva a configuração de provedores HTTPS compatíveis com chaves salvas no Dragon (como Milion e SubQ), o modelo padrão, o esforço de raciocínio e preferências de interface. Confirme os domínios na caixa de diálogo. As chaves recebidas são gravadas no armazenamento de credenciais do perfil e podem ser usadas pelos programas com acesso a esse perfil. Sair, apagar o cofre ou remover um provedor na origem não revoga chaves nem apaga cópias locais. Para revogar uma chave, use o painel do provedor.

Os logins Google/Antigravity, cookies, credenciais do sistema, chaves definidas apenas no ambiente, permissões, servidores MCP, arquivos e caminhos da máquina ficam fora do cofre. Faça a autorização do Antigravity em cada computador. O Android pareado usa os modelos do computador conectado.

### Dados e limites da distribuição

A sincronização leva o texto das conversas à conta. Sem o cofre, as chaves ficam no computador. Sessões de provedores, anexos, projetos, ferramentas externas e configurações da máquina ficam locais. Os textos no servidor não têm criptografia de ponta a ponta. Cópias baixadas permanecem no perfil local ao sair. O cadastro requer usuário de 4 a 31 caracteres e senha com pelo menos 12 caracteres. Ainda não há recuperação por e-mail.

A distribuição inclui o agente e módulos do Dragon. A máquina virtual Linux de contas isoladas, servidores MCP externos e ferramentas pessoais de navegador e vídeo exigem configuração própria. Alguns recursos podem depender de executáveis e permissões do sistema. Os recursos experimentais da versão de desenvolvimento podem não estar disponíveis nestes pacotes.

## Android 1.6.0

O celular pode acessar o Dragon pela rede de casa ou por 4G/5G com a opção de acesso remoto ativada no PC. O computador executa as tarefas e mantém as sessões. Instale a atualização sobre o aplicativo existente para preservar os dados locais.

**[Baixar para Android](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Android.apk)** · [Notas de versão](https://github.com/SirusInsano/Dragon-Harness/releases/latest)

| Nova sessão | Projetos e histórico | Plug-ins |
| --- | --- | --- |
| ![Nova sessão com seletor de modelo](docs/start.png) | ![Barra lateral com projetos](docs/ui.png) | ![Ferramentas e plug-ins](docs/plugins.png) |

Telas da interface em português com um projeto de demonstração. A lista de modelos, as ferramentas e os projetos dependem da instalação do PC.

## Central do Dragon no Android

No menu **•••**, abra **Painel de agentes**, **Navegador do agente** ou **Arquivos e vídeos**. Volte ao chat pelo botão Voltar do Android. Para usar essas telas, o computador precisa do módulo atualizado e o celular precisa estar autorizado para acesso completo.

| Agentes | Arquivos |
| --- | --- |
| ![Uso do computador e tokens da sessão](docs/panel.png) | ![Prévia de uma imagem de demonstração](docs/panel-files.png) |

- **Agentes** mostra carga do PC, RAM, memória do host e consumo acumulado por agente desde que o host foi aberto. Os preços são estimativas quando há tarifa disponível.
- **Navegador** mostra uma prévia da aba do agente principal ou de um subagente. Toque em **Acompanhar** para renovar a imagem enquanto a tela estiver aberta. É uma visualização, sem controle remoto do mouse ou do teclado. Páginas de autenticação e abas encerradas podem ficar indisponíveis.
- **Arquivos** permite visualizar imagens, áudio e vídeos compatíveis, e baixar arquivos da pasta Entregas e das bibliotecas de mídia do Dragon. Tamanho máximo de 512 MB por arquivo. O Android permite escolher onde salvar.
- **Ativar avisos** habilita notificações de conclusão, falhas e solicitações pendentes. A consulta em segundo plano é periódica, sujeita ao agendamento e à economia de bateria do Android. Não há garantia de entrega imediata.
- **Ativar biometria** protege a abertura e o retorno ao app. O Android pode oferecer a credencial de bloqueio do aparelho conforme a versão e a configuração. O bloqueio protege a interface. Ele não encerra tarefas do PC nem revoga o pareamento.
- Se a rede mudar ou o host reiniciar, o app tenta restabelecer a conexão com intervalos progressivos durante o uso. Uma recarga pode descartar rascunhos ainda não enviados.

## Conexão

1. Deixe o computador ligado, com o Dragon Harness 1.6.5 aberto. A atualização do APK não altera o computador.
2. No PC, abra **Aplicativo → Parear celular**. Para usar o Wi-Fi, selecione uma rede local de confiança com máscara /24 e clique em **Aplicar rede**. Aguarde a ativação. Para usar a rede móvel com cloudflared instalado no computador, escolha **Ativar 4G/5G pela Cloudflare** e aguarde a indicação de acesso remoto.
3. Se o aparelho já está pareado, abra o app atualizado. A reconexão usa a chave salva para localizar o novo endereço do PC. No primeiro uso, escolha **Gerar QR e código** no computador.
4. Toque em **Ler QR do PC** no aplicativo Android ou escolha **Inserir código**. O QR é de uso único, vale por cinco minutos e deve ser mantido em segredo.
5. Para acessar ferramentas e projetos, escolha **Liberar modelos e ferramentas** no PC e confirme o aparelho. No celular, toque em **Já liberei no PC**.

## O que você pode fazer

- Abra o menu superior esquerdo para alternar entre espaços de trabalho, retomar sessões, abrir plug-ins e acessar automações.
- Escolha o modelo e o modo de trabalho, envie mensagens, selecione anexos e acompanhe as respostas e as ferramentas.
- No menu **•••** do Android, use **Conversas leves** para ver somente os chats criados no modo leve. Use **Abrir Dragon completo** para voltar.

A interface completa requer o módulo do PC com suporte a workspace. O cliente Android depende do computador pareado. Janelas nativas do Windows, o navegador incorporado do Electron e ações que dependem de integração local podem exigir o computador. Os recursos disponíveis variam conforme o perfil e a versão do host.

**Autorize somente um aparelho de confiança.** A interface completa tem as permissões do proprietário dentro do Dragon, inclusive acesso a projetos, histórico, configurações e execução de ferramentas. No atalho do PC, escolha **Voltar ao modo leve** para retirar a permissão ou **Revogar acesso** para desconectar. Outro pareamento substitui o anterior.

## Atualizações no Android

O cliente consulta a versão estável mais recente no GitHub a cada abertura do aplicativo. Também é possível tocar em **Buscar atualizações** no menu. Quando encontra uma nova versão, o aplicativo baixa o APK, confere o identificador, a versão e o certificado de assinatura e oferece a instalação. O Android solicita autorização para instalar. Não há instalação silenciosa.

## Privacidade

O cliente usa HTTPS com verificação do certificado apresentado durante o pareamento. O WebView usa uma conexão local em 127.0.0.1 com uma sessão temporária. O tráfego entre telefone e computador passa por um túnel TLS com certificado verificado pelo aplicativo. O segredo do aparelho é protegido com Android Keystore. A câmera é usada localmente para ler o QR. O cliente não precisa de chaves de provedores de IA. As verificações de versão consultam o GitHub sem enviar as conversas ou o código de pareamento.

O acesso remoto é opcional. A Cloudflare transporta a conexão e vê metadados de rede. O Supabase Realtime transmite uma consulta aleatória e o endereço criptografado do túnel. A descoberta depende da disponibilidade desses serviços. O tráfego do Dragon é protegido por uma conexão TLS interna com o certificado do PC verificado pelo celular.

## Compilar o cliente

Use Windows, JDK 17 e Android SDK com a plataforma 37.0 e Build Tools 36.0.0. Configure `ANDROID_HOME`, `DRAGON_KEYSTORE` com o caminho do seu próprio arquivo PKCS12 e `DRAGON_PASS` com sua senha. Execute `android/build.ps1` no PowerShell. O script verifica o SHA-256 das dependências ZXing Core 3.5.3 e nv-websocket-client 2.14. Uma compilação assinada com outra chave não pode atualizar a distribuição oficial.

## Publicar uma versão Android

Aumente `versionCode` e `versionName` no manifesto, assine com a mesma chave e publique o APK como `Dragon-Harness-Android.apk` em uma release estável com tag `vX.Y.Z`. Mantenha nas versões estáveis o APK, os três ZIPs de desktop, os hashes e o manifesto assinado dragon-desktop.json. O código de assinatura e as configurações pessoais devem ficar fora do repositório.

O leitor de QR usa [ZXing](https://github.com/zxing/zxing), sob [Apache 2.0](android/ZXING-LICENSE.txt). O transporte usa [nv-websocket-client](https://github.com/TakahikoKawasaki/nv-websocket-client), também sob Apache 2.0.
