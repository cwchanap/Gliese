# クエスト 3：第二の試練：霧沼

ミラの冬の蓄えには月光苔が足りない。リラは霧沼の橋でグリクと落ち合い、霧に包まれた池のほとりで、明日いっしょに川へ来てほしいと彼に頼む。

::: story
id: prologue.trial-mistfen
chapter: prologue
map: overworld
:::

::: dialogue
npc: mira
map: item-shop
branch: objective:ask-mira-about-stores
speaker: ミラ
:::

ボラクの使いかい？いいね。薬草屋に村の入り用を聞きに来る狩人なんて、立派なもんだ。あんたの父親は教え上手だね。今もこうして、あんたに教えてるんだから。

冬の蓄えの月光苔が足りないんだ。雪が降る頃に熱を遠ざけてくれる苔でね、霧沼の奥にしか生えないのさ。

四株あれば乗り切れる。沼のことなら、リラが誰よりも詳しい。村の西の、霧沼の橋で待ってるよ。

ガマには気をつけな。怒ると膨れ上がるんだけど、あいつらは年中怒ってるからね。

::: dialogue
npc: mira
map: item-shop
branch: quest:prologue-trial-mistfen
speaker: ミラ
choices: shop, close
shop: miras-item-shop
:::

月光苔を四株、霧沼の奥からだよ。道中に入り用なものはあるかい？

::: dialogue
npc: lirra-mistfen
branch: objective:meet-lirra-mistfen
speaker: リラ
:::

もう第二の試練？どんどん速くなってるじゃない。

月光苔は、霧の中でほのかに光るの。水辺で淡い緑の光を探して。この窪地のあちこちに、点々と生えてるわ。

沼の花はきれいよ。でも、匂いは嗅がないで。本気で言ってるの。

霧沼のヒキガエルは本当に厄介だよ。後ろに隠れて毒を吐くし、罠にもかからないんだから。

今回も一緒に入ってあげる。前に飛び出してくる奴はグリックが誘い込んで。後列を狙うのも手当てするのも、いつでも合図してね。

[グリク] ありがとう、リラ。いてくれると心強いよ。

::: dialogue
npc: lirra-mistfen
branch: objective:gather-moonmoss
speaker: リラ
:::

四株ね。光をたどって、足元はしっかりした地面を歩いて。

ガマが膨らんだら、先に叩けって合図だと思って。

::: dialogue
npc: lirra-mistfen
branch: objective:rest-at-the-pond
speaker: リラ
:::

四株、ちゃんと揃った？じゃあ、帰る前に池のほとりでちょっとだけ座っていかない？ほんの少しだけ。先に行って待ってるわ。

::: dialogue
npc: lirra-mistfen
branch: always
speaker: リラ
:::

ここは霧が、何もかも隠してくれる。それが、たまに心地いいの。

::: scene
id: prologue.mistfen-pond-rest
:::

霧が、静まり返った水面に濃く垂れこめている。しばらく、二人とも何も言わなかった。

[リラ] 先のこと、考えたりする？狩人になったあとのことよ。

[グリク] 狩りをして、蓄えを満たして、年を取って、じいちゃんみたいにつまらない昔話をするんだ。

[リラ] それは先のことじゃないわ。ただの、今日の続きよ。

[リラ] 明日、全部終わったら、川までわたしと来て。見せたい場所があるの。グリクにだけ。

[グリク] どんな場所だ？

[リラ] 見ればわかる場所よ。さあ、行こう。ミラに、ガマに食べられたと思われちゃう。

::: dialogue
npc: drogg-lodge
map: guild-hall
branch: quest:prologue-trial-mistfen
speaker: ドロッグ
:::

苔摘みだってよ！恐れ知らずの狩人様がな！村じゅうに、キノコは全部しまって鍵をかけとけって知らせてやらなきゃな。

わかったわかった。冬は長いし、熱病はもっとたちが悪い。大事なことだ。親父には、俺が言ったって黙っとけよ。

::: dialogue
npc: borak
map: guild-hall
branch: quest:prologue-trial-mistfen
speaker: ボラク
:::

狩人が養うのは村であって、己の誇りではない。ミラが必要としているものを届けてやれ。

::: dialogue
npc: mira
map: item-shop
branch: objective:deliver-moonmoss
speaker: ミラ
:::

四株、葉っぱ一枚傷んでないね。これでこの冬、村は安心して眠れるよ。

それに、リラが笑って帰ってきたよ。苔くらいで、あの子があんな顔をするもんかね。

あんたが出てる間に、ボラクが寄っていったよ。第三の試練は、銀松林のイノシシ王だってさ。ドロッグが北門で待ってるよ。

はっきり言えって頼まれたから、そのとおり言うよ。気をつけるんだよ、グリク。
