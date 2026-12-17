# Dragon Harness

Abra o Dragon Harness no celular e continue os projetos que estão no computador. O aplicativo carrega a interface web do próprio Dragon pela sua rede privada. O PC mantém as sessões, executa as ferramentas e conversa com o provedor de IA.

**[Baixar para Android](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Android.apk)** · [Notas de versão](https://github.com/SirusInsano/Dragon-Harness/releases/latest)

| Nova sessão | Projetos e histórico | Plug-ins |
| --- | --- | --- |
| ![Nova sessão com seletor de modelo](docs/start.png) | ![Barra lateral com projetos](docs/ui.png) | ![Ferramentas e plug-ins](docs/plugins.png) |

Telas da interface em português com um projeto de demonstração. A lista de modelos, as ferramentas e os projetos dependem da instalação do PC.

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

O cliente consulta a versão estável mais recente no GitHub ao abrir ou voltar ao aplicativo, com intervalo de seis horas entre consultas bem-sucedidas. A opção **Buscar atualizações** permite verificar antes. Quando encontra uma nova versão, o aplicativo baixa o APK, confere o identificador, a versão e o certificado de assinatura e oferece a instalação. O Android solicita autorização para instalar. Não há instalação silenciosa.

## Privacidade

O cliente usa HTTPS com verificação do certificado apresentado durante o pareamento. O WebView usa uma conexão local em 127.0.0.1 com uma sessão temporária. O tráfego entre telefone e computador passa por um túnel TLS com certificado verificado pelo aplicativo. O segredo do aparelho é protegido com Android Keystore. A câmera é usada localmente para ler o QR. O cliente não precisa de chaves de provedores de IA. As verificações de versão consultam o GitHub sem enviar as conversas ou o código de pareamento.

## Compilar o cliente

Use Windows, JDK 17 e Android SDK com a plataforma 37.0 e Build Tools 36.0.0. Configure `ANDROID_HOME`, `DRAGON_KEYSTORE` com o caminho do seu próprio arquivo PKCS12 e `DRAGON_PASS` com sua senha. Execute `android/build.ps1` no PowerShell. O script verifica o SHA-256 da dependência ZXing Core 3.5.3. Uma compilação assinada com outra chave não pode atualizar a distribuição oficial.

## Publicar uma versão Android

Aumente `versionCode` e `versionName` no manifesto, assine com a mesma chave e publique o APK como `Dragon-Harness-Android.apk` em uma release estável com tag `vX.Y.Z`. Mantenha esse arquivo nas releases compartilhadas entre plataformas. O código de assinatura e as configurações pessoais devem ficar fora do repositório.

O leitor de QR usa [ZXing](https://github.com/zxing/zxing), sob [Apache 2.0](android/ZXING-LICENSE.txt).
