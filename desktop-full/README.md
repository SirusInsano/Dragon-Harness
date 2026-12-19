# Dragon Harness Desktop

Este diretório reúne a inicialização e os módulos personalizados incluídos nos pacotes 1.4. O motor base é o [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/tree/5cbf6b8d614020bb10f4c1343b0f26c61a40767f), sob licença MIT. Os módulos dependem da interface e do host compilados, das bibliotecas nativas e do runtime de cada plataforma. Este recorte de código não é uma distribuição compilável por conta própria.

Para instalar o aplicativo, use os arquivos completos da [prévia 1.4.1](https://github.com/SirusInsano/Dragon-Harness/releases/tag/v1.4.1-preview.1). O perfil é criado na primeira abertura em uma pasta DragonHarness dentro dos dados de aplicativos do usuário.

## Conexão com o Android 1.5

O código do módulo móvel nesta pasta usa o protocolo DH2. Os ZIPs da prévia 1.4.1 foram publicados com DH1 e não incluem a atualização. A release 1.5.0 distribui o APK e o código do módulo. Para utilizar a nova conexão é preciso integrar o módulo ao host do Dragon.

- Inclua os módulos de `dragon/mobile` e `dragon/account` com suas dependências no host. Mantenha a pasta `mobile-private` do perfil para preservar o certificado e o aparelho pareado.
- Para o Wi-Fi, configure o arquivo `mobile-private/network.json` com o nome da interface e a sub-rede privada /24 do computador. Por exemplo, `{"adapter":"Ethernet","subnet":"192.168.1","remote":false}` atende à faixa 192.168.1.0/24. A porta TCP 48781 deve aceitar apenas conexões da rede de casa.
- Para o acesso remoto, instale o [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) no PATH do processo ou defina `DRAGON_CLOUDFLARED` com o caminho do executável. Ative a opção no painel de pareamento. O endereço do túnel é temporário. O dispositivo pareado pode descobrir o novo endereço pelo Supabase Realtime, que precisa aceitar canais de broadcast públicos. As respostas são criptografadas e vinculadas à consulta.
- Para desativar o túnel, use **Desativar 4G/5G**. Para invalidar a chave do aparelho, use **Revogar acesso**.
