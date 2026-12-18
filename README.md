# Dragon Harness

## Dragon Harness · conta e pareamento

[Android](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.3.0-preview.1/Dragon-Harness-Android.apk) · [Mac Apple Silicon](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.3.0-preview.1/Dragon-Harness-Mac-Apple-Silicon.zip) · [Mac Intel](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.3.0-preview.1/Dragon-Harness-Mac-Intel.zip) · [Windows x64 para outro PC](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.3.0-preview.1/Dragon-Harness-Windows-x64.zip) · [SHA-256](https://github.com/SirusInsano/Dragon-Harness/releases/download/v1.3.0-preview.1/SHA256SUMS.txt)

**No PC principal que já tem o agente completo atualizado**, abra **Aplicativo → Conta e sincronização**, entre e ative a sincronização automática. Marque a opção de incluir as conversas locais se quiser trazer o histórico anterior. Para acessar as ferramentas em outro aparelho, abra **Aplicativo → Parear celular ou Mac**, escolha o tipo de aparelho e gere um código. Confirme o acesso completo apenas para um dispositivo seu.

**No Mac ou em outro PC**, extraia o ZIP e abra Dragon Harness. Use **Conectar ao meu PC** na entrada ou **Modelos e ferramentas do PC** após entrar. Cole o código gerado no PC principal e, depois de liberar o acesso lá, escolha **Abrir Dragon completo**.

**No Android**, abra **Minha conta e histórico** no menu ou use **Entrar ou criar conta** na tela inicial. Leia o QR para parear. O aplicativo estável v1.2.0 continua disponível e a prévia precisa ser instalada manualmente.

Esses downloads são para os aparelhos que acessam o PC principal. O pacote do servidor completo para uma instalação nova ainda não faz parte desta prévia. O modo conectado usa a rede privada Tailscale e depende do PC ligado para executar modelos, abrir arquivos e usar ferramentas. A nuvem permite sincronizar o histórico de texto com o PC desligado. Para conversar nesse modo, configure uma chave de modelo compatível em cada aparelho.

**Dados e acesso.** O cadastro usa um nome de 4 a 31 caracteres e senha de pelo menos 12 caracteres. Ainda não há recuperação por e-mail. As mensagens de texto são armazenadas por conta, sem criptografia de ponta a ponta. O histórico enviado a um modelo é compartilhado com o provedor escolhido. As chaves de IA ficam no aparelho. Ao sair do agente no PC principal, as conversas baixadas permanecem no perfil local. Use apenas em computadores de confiança.

**Validação.** Testes em Windows e em rede local simulada. O APK foi assinado, mas ainda não foi testado em celular físico nesta versão. Os pacotes para Mac têm assinatura ad hoc e ainda não passaram por notarização ou teste em Mac real. O Windows está sem assinatura comercial. A abertura pode ser bloqueada pelo sistema.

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

1. Deixe o PC ligado, com o Dragon Harness aberto e o módulo Dragon Mobile instalado. Este repositório distribui o cliente. O módulo do computador é um pré-requisito separado.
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
