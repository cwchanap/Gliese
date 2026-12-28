# 任務 3：第二試：霧沼

米拉的冬季存糧缺月光苔。莉拉在霧沼橋與格里克會合，在霧中的水塘邊，她邀他明天一起去河邊。

::: story
id: prologue.trial-mistfen
chapter: prologue
map: overworld
:::

::: dialogue
npc: mira
map: item-shop
branch: objective:ask-mira-about-stores
speaker: 米拉
:::

是波拉克叫你來的？很好。肯來問採藥婦村子缺什麼的獵人，才算有出息。你父親教得好，如今也正在教你。

冬季存糧裡，月光苔不夠了。下雪時它能防發燒，而且只長在霧沼深處。

四叢就夠我們撐過去了。論熟悉沼澤，沒人比得上莉拉。她會在村子西邊的霧沼橋等你。

小心那些蟾蜍。牠們一生氣就鼓成一團，偏偏牠們老是在生氣。

::: dialogue
npc: mira
map: item-shop
branch: quest:prologue-trial-mistfen
speaker: 米拉
choices: shop, close
shop: miras-item-shop
:::

四叢月光苔，要從霧沼深處採。路上需要帶點什麼嗎？

::: dialogue
npc: lirra-mistfen
branch: objective:meet-lirra-mistfen
speaker: 莉拉
:::

已經是第二試了？你越來越快了嘛。

月光苔在霧裡會發出淡淡的光。去水邊找淡綠色的光。這一整片沼地到處都有。

沼澤的花很漂亮。別去聞。我是認真的。

霧沼裡的蟾蜍最討厭了，老愛躲在後頭噴毒，套索根本綁不住牠們。

我照樣跟你進沼澤。前面那些撲上來的交給你引，需要我盯後排還是補血，隨時喊我。

[格里克] 謝了，莉拉。有你在，這趟穩多了。

::: dialogue
npc: lirra-mistfen
branch: objective:gather-moonmoss
speaker: 莉拉
:::

四叢。跟著光，踩著實地走。

蟾蜍要是鼓起來，你就搶先出手。

::: dialogue
npc: lirra-mistfen
branch: objective:rest-at-the-pond
speaker: 莉拉
:::

四叢都採到了？那回去之前，先陪我去水塘邊坐一下。一下下就好。我在那邊等你。

::: dialogue
npc: lirra-mistfen
branch: always
speaker: 莉拉
:::

這裡的霧把什麼都藏了起來。有時候，我挺喜歡這樣的。

::: scene
id: prologue.mistfen-pond-rest
:::

濃霧壓在靜止的水面上。有好一會兒，兩個人都沒說話。

[莉拉] 你有沒有想過以後？我是說，當上獵人之後。

[格里克] 我會打獵，會存糧，會變老，然後像爺爺一樣講爛故事。

[莉拉] 那不是以後，只是更多的今天。

[莉拉] 明天，等這一切結束，跟我一起去河邊。有個地方想帶你去看，只給你看。

[格里克] 什麼樣的地方？

[莉拉] 要親眼看了才懂的那種。好啦，走吧。米拉會以為我們被蟾蜍吃掉了。

::: dialogue
npc: drogg-lodge
map: guild-hall
branch: quest:prologue-trial-mistfen
speaker: 德洛格
:::

採苔蘚耶！威風凜凜的獵人！我得去通知全村，把蘑菇都鎖好。

好啦好啦。冬天很長，發燒更慘。這件事確實重要。別跟父親說是我講的。

::: dialogue
npc: borak
map: guild-hall
branch: quest:prologue-trial-mistfen
speaker: 波拉克
:::

獵人餵飽的是村子，不是自己的面子。把米拉需要的帶給她。

::: dialogue
npc: mira
map: item-shop
branch: objective:deliver-moonmoss
speaker: 米拉
:::

四叢，連一片葉子都沒壓傷。今年冬天，村子可以睡得安穩些了。

還有，莉拉是笑著回來的，她可從來不會為了苔蘚笑成那樣。

你出門的時候，波拉克來過了。第三試是銀松林的野豬王。德洛格在北門等你。

他要我直接講清楚，那我就說了：小心點，格里克。
