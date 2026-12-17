# Dragon Harness

Cliente remoto para conversar com o agente em um PC com Dragon Harness. O computador executa as ferramentas, mantém o histórico e faz as chamadas ao provedor de IA.

## Downloads

| Plataforma | Aplicativo | Código |
| --- | --- | --- |
| Android 9 ou superior | [Baixar APK](https://github.com/SirusInsano/Dragon-Harness/releases/latest/download/Dragon-Harness-Android.apk) | [android](android/) |

## Conexão

1. Deixe o PC ligado, com o Dragon Harness aberto e o módulo Dragon Mobile instalado. Este repositório distribui o cliente. O módulo do computador é um pré-requisito separado.
2. Conecte o telefone e o computador à mesma rede privada do Tailscale. A política da rede deve permitir o acesso ao PC na porta TCP 48781.
3. No computador, abra o atalho **Dragon Harness - Parear celular**.
4. Toque em **Ler QR do PC** no aplicativo Android ou escolha **Inserir código**. O QR é de uso único, vale por cinco minutos e deve ser mantido em segredo.
5. Toque em **Nova conversa** para criar uma tarefa. Quando uma ferramenta pedir autorização, confira a solicitação no PC.

O pareamento substitui o aparelho anterior. Para revogá-lo, use o atalho no computador. O celular mostra conversas de texto iniciadas pela ponte móvel, com as mensagens mais recentes, o modelo e a atividade do agente. Os comandos do agente usam as permissões do computador. Autorize somente aparelhos de confiança.

## Atualizações

O cliente consulta a versão estável mais recente no GitHub ao abrir ou voltar ao aplicativo, com intervalo de seis horas entre consultas bem-sucedidas. A opção **Buscar atualizações** permite verificar antes. Quando encontra uma nova versão, o aplicativo baixa o APK, confere o identificador, a versão e o certificado de assinatura e oferece a instalação. O Android solicita autorização para instalar. Não há instalação silenciosa.

## Privacidade

O cliente usa HTTPS com verificação do certificado apresentado durante o pareamento. O segredo do aparelho é protegido com Android Keystore. A câmera é usada localmente para ler o QR. O cliente não precisa de chaves de provedores de IA. As verificações de versão consultam o GitHub sem enviar as conversas ou o código de pareamento.

## Compilar o cliente

Use Windows, JDK 17 e Android SDK com a plataforma 37.0 e Build Tools 36.0.0. Configure `ANDROID_HOME`, `DRAGON_KEYSTORE` com o caminho do seu próprio arquivo PKCS12 e `DRAGON_PASS` com sua senha. Execute `android/build.ps1` no PowerShell. O script verifica o SHA-256 da dependência ZXing Core 3.5.3. Uma compilação assinada com outra chave não pode atualizar a distribuição oficial.

## Publicar uma versão Android

Aumente `versionCode` e `versionName` no manifesto, assine com a mesma chave e publique o APK como `Dragon-Harness-Android.apk` em uma release estável com tag `vX.Y.Z`. Mantenha esse arquivo nas releases compartilhadas entre plataformas. O código de assinatura e as configurações pessoais devem ficar fora do repositório.

O leitor de QR usa [ZXing](https://github.com/zxing/zxing), sob [Apache 2.0](android/ZXING-LICENSE.txt).
