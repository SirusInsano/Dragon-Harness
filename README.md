# Dragon Harness

## Dragon Harness 1.4 · agente local para Windows e macOS

[Windows x64](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.4.0-preview.1/Dragon-Harness-Full-Windows-x64.zip) · [Mac Apple Silicon](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.4.0-preview.1/Dragon-Harness-Full-Mac-Apple-Silicon.zip) · [Mac Intel](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.4.0-preview.1/Dragon-Harness-Full-Mac-Intel.zip) · [SHA-256](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.4.0-preview.1/SHA256SUMS.txt)

O agente, o histórico local, os projetos, o terminal e as ferramentas rodam em cada computador. Você pode desligar o outro PC. A conexão com a internet continua necessária para serviços como os modelos em nuvem e a sincronização.

### Primeira abertura

1. **Windows** — extraia o ZIP inteiro em uma pasta de caminho curto. Abra `Dragon Harness.exe` dentro da pasta. **Mac** — descompacte e mova `Dragon Harness.app` para Aplicativos.
2. **Modelos** — abra Configurações → Modelos em cada máquina para configurar seus provedores. Há predefinições para SubQ e Milion. Para Antigravity, instale a CLI oficial `agy` na máquina e entre na sua conta. O catálogo depende do plano e das permissões de cada provedor.
3. **Histórico opcional** — em Aplicativo → Conta e sincronização, entre com a mesma conta nos dois computadores e clique em **Ativar sincronização automática** em cada um. No computador que contém as conversas antigas, marque a opção de incluí-las para trazer o histórico anterior. Para abrir o mesmo projeto, leve os arquivos dele ao outro computador separadamente.
4. **Somente para celular** — abra Aplicativo → Parear celular no computador que executará as tarefas. Com os aparelhos na mesma rede privada Tailscale, leia o QR pelo Dragon no Android. O acesso remoto às ferramentas requer que esse computador esteja ligado e com o Dragon aberto. Libere acesso completo apenas no seu celular.

[Prévia Android com conta](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.3.0-preview.1/Dragon-Harness-Android.apk) · [Android estável](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Android.apk)

### Dados e limites da prévia

A sincronização leva o texto das conversas à conta. Chaves de IA, sessões de provedores, anexos, projetos, ferramentas externas e configurações da máquina ficam locais. Os textos no servidor não têm criptografia de ponta a ponta. Cópias baixadas permanecem no perfil local ao sair. O cadastro requer usuário de 4 a 31 caracteres e senha com pelo menos 12 caracteres. Ainda não há recuperação por e-mail.

A distribuição inclui o agente e módulos do Dragon. A máquina virtual Linux de contas isoladas, servidores MCP externos e ferramentas pessoais de navegador e vídeo exigem configuração própria. Alguns recursos podem depender de executáveis e permissões do sistema. A prévia para desktop tem atualização manual.

O teste de Windows cobriu a inicialização com perfil limpo, o histórico local e a leitura de arquivo por ferramenta. A correção inclui o módulo `stream-protocol.js` que faltava na inicialização. Os dois ZIPs de macOS foram conferidos sem executar em um Mac real. O Mac usa assinatura ad hoc, sem notarização da Apple. O Windows não tem assinatura comercial. O sistema pode bloquear a abertura.

Os módulos de desktop estão em [desktop-full](desktop-full/). A pasta [desktop](desktop/) contém o cliente anterior e componentes usados pelo Android.

## Android · versão estável

Abra o Dragon Harness no celular e continue os projetos que estão no computador. O aplicativo carrega a interface web do próprio Dragon pela sua rede privada. O PC mantém as sessões, executa as ferramentas e conversa com o provedor de IA.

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

## Downloads

| Plataforma | Aplicativo | Código |
| --- | --- | --- |
| Android 9 ou superior com WebView atualizado | [Baixar APK](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Android.apk) | [android](android/) |

## Conexão

1. Deixe o PC ligado, com o Dragon Harness aberto e o módulo Dragon Mobile instalado. O pacote de desktop 1.4 já inclui o módulo do computador.
2. Conecte o telefone e o computador à mesma rede privada do Tailscale. A política da rede deve permitir o acesso ao PC na porta TCP 48781.
3. No computador, abra o atalho **Dragon Harness - Parear celular**.
4. Toque em **Ler QR do PC** no aplicativo Android ou escolha **Inserir código**. O QR é de uso único, vale por cinco minutos e deve ser mantido em segredo.
5. No atalho do PC, escolha **Liberar app completo** e confirme o aparelho. No celular, toque em **Já liberei no PC**. Se já usava a versão 1.0, basta este passo após a atualização do PC e do APK.

## O que você pode fazer

- Abra o menu superior esquerdo para alternar entre espaços de trabalho, retomar sessões, abrir plug-ins e acessar automações.
- Escolha o modelo e o modo de trabalho, envie mensagens, selecione anexos e acompanhe as respostas e as ferramentas.
- No menu **•••** do Android, use **Conversas leves** para ver somente os chats criados no modo leve. Use **Abrir Dragon completo** para voltar.

A interface completa requer o módulo do PC com suporte a workspace. O aplicativo não funciona de forma independente. Janelas nativas do Windows, o navegador incorporado do Electron e ações que dependem de integração local podem exigir o computador. Os recursos disponíveis variam conforme o perfil e a versão do host.

**Autorize somente um aparelho de confiança.** A interface completa tem as permissões do proprietário dentro do Dragon, inclusive acesso a projetos, histórico, configurações e execução de ferramentas. No atalho do PC, escolha **Voltar ao modo leve** para retirar a permissão ou **Revogar acesso** para desconectar. Outro pareamento substitui o anterior.

## Atualizações

O cliente consulta a versão estável mais recente no GitHub a cada abertura do aplicativo. Também é possível tocar em **Buscar atualizações** no menu. Quando encontra uma nova versão, o aplicativo baixa o APK, confere o identificador, a versão e o certificado de assinatura e oferece a instalação. O Android solicita autorização para instalar. Não há instalação silenciosa.

## Privacidade

O cliente usa HTTPS com verificação do certificado apresentado durante o pareamento. O WebView usa uma conexão local em 127.0.0.1 com uma sessão temporária. O tráfego entre telefone e computador passa por um túnel TLS com certificado verificado pelo aplicativo. O segredo do aparelho é protegido com Android Keystore. A câmera é usada localmente para ler o QR. O cliente não precisa de chaves de provedores de IA. As verificações de versão consultam o GitHub sem enviar as conversas ou o código de pareamento.

## Compilar o cliente

Use Windows, JDK 17 e Android SDK com a plataforma 37.0 e Build Tools 36.0.0. Configure `ANDROID_HOME`, `DRAGON_KEYSTORE` com o caminho do seu próprio arquivo PKCS12 e `DRAGON_PASS` com sua senha. Execute `android/build.ps1` no PowerShell. O script verifica o SHA-256 da dependência ZXing Core 3.5.3. Uma compilação assinada com outra chave não pode atualizar a distribuição oficial.

## Publicar uma versão Android

Aumente `versionCode` e `versionName` no manifesto, assine com a mesma chave e publique o APK como `Dragon-Harness-Android.apk` em uma release estável com tag `vX.Y.Z`. Mantenha esse arquivo nas releases compartilhadas entre plataformas. O código de assinatura e as configurações pessoais devem ficar fora do repositório.

O leitor de QR usa [ZXing](https://github.com/zxing/zxing), sob [Apache 2.0](android/ZXING-LICENSE.txt).
