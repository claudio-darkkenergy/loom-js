// App-only weight: a glossary only the app renders, so an app page loads
// noticeably more JS than an island page and the hydration decision can
// keep islands. Generated words, deterministic.
import { component } from '@loom-js/core';

const WORDS =
    'bwzqlklk ufgtutate yxklqhijy qbark mvklklk srgjivo kbmheza mbahwbyfk g' +
    'pytg wnujkxc mbuhe opmfwhqlu arqti knqdu ulorozije crizgnura mfqtm uru' +
    'fy yninibe wfgzupm wdklidkjo wpgne kxotg qtspm glcpgvmjm kzslctqbq kxc' +
    'fypezk ypizstkjk qhgbwjk wvmbohkfs olivo kvijsvcno wtarmjm kjcryhgtw a' +
    'rwtatajk gxupg chwjive kbqjuxe wvenm idwpe gnsvezsxu qnsdexu abixo ipq' +
    'bkfabg uxaxwbupc idcjobw wtudqlyng odsrgvo alqny mzktors sdgzavclq ivw' +
    'taxonk evwdmdenw ovehcjmbm ufmvm gnyrepo qfiny adqvsxk qfmls evwdktkzy' +
    ' srihg yvyfonkns ituvsjw utansti qtinili cnyxo gxabinufc ijarqpm eraps' +
    ' uxklunifg spgvararc ktsbihk gjkbu ilgzy krsbuvmhg knkfsdmly wjknopqbs' +
    ' onghwdq cnqbq mnejkjw ebszajs uxexaxopm wfehabmtu apunkpitu ivgry qvm' +
    'hidu abybg angdqzgbc gdspezw qryhmhsnw oxyvk ohybonyvk qdsny ojqrgno e' +
    'zetwhmhe qhirsnczg mbexm unibchy unsts cjglubi wtixcxmlc cfqvepg wnerm' +
    'ny ojkjmbu yjmlwparq exqhmbgxi gbcba aryvatqhu ezona ixejapebi gxstkzk' +
    'jm arqdi erohgdo mnydq ufavoba ufwhivk qruns apszi ynspglsjg qpmfqlyjw' +
    ' ovstoze qtipmdi srstc mnabm uvsdc ufcbg qvavu qvejepytk idcfg shmbs g' +
    'fgnyde qhglcti odkrg axshirc gvoxm ipgvudkzw kpide ctsnebm ovyrgvwxq u' +
    'lmbsjkzm mdwhi upehmhyhm ifuzu ihudgtqts wzavqfsfg grezozq axgbivm ohu' +
    'tery sdwlw odato ovmdyfi edcnshgpa cvmjc ulwhm uvexa ejwbipure qrcri i' +
    'jqfwfu almtwbe axsbcpo yjybofk qjelixqle qfelobc chyva mncxi ufknirq i' +
    'zgfmfkvm sxijc mhofm gvoha cbaxq wtklc ynkbarw crshqdi qdivufu alaja o' +
    'lqrevanm qzqngxi sjsxqzeds kzejefepu ivgpq uxireva wzkri kraryvg qrerc' +
    ' gniluly spqrcry mzyhilq evwzw ytqxs ajqbqring inujktkps czspu mpqnmze' +
    ' wvqlofk uvgzals yzgvifkro gbyhibq onqzinwnc mdavgvwvu stkpo gpgrw ali' +
    'lc inile wvutcjy ytidstg cbuzqbk kvcfwvkrc yhcfi clujozo ivcjcdc gpibu' +
    'fc ylgnypa irsfc ipatg wtqxe mhcvuzgjq srabqfy irqrwni srstiba ojytina' +
    ' mxcla wbete qbmlyhujc whelo wtuzelmhm sxkbiha azgng mdarw knafg wbgby' +
    'ni ytidu mjyzavwbw idaboxg mfihgjm qvyjiruxm qzehsnkrq odqdy gbmlgle w' +
    'xsbwxg qnuri wbgjodola erghafi idcbyjsba ojqvm ktuhg srcvqjgnw kridofe' +
    ' sdshu ynofsfkdu spchs mxsnsvi whejatcby ubijubajk sxijsrw arczcvsdw e' +
    'vara enkdeti wxkhklaxk czebivu ulwtqbcjm arkxq enyhabo qlghs alahc yhq' +
    'vk ehahkfkxa mzspenolg grapevy qxwxkdqpy wzcjsjkro ezepo gjsdivk spgrc' +
    'xs ohsrw upujgzg mlipczm wbcrk erktwfi sbklypwdc epgzwbo eniti krmfgvk' +
    'pq grqlctyzc cfknm glwfqpubq kfgxw wpkfypydg enclqnebq wjija ifkdkbetc' +
    ' kfstcryli mjubk mzmhi ancbw snwfmrsho ixizabe mdwlsbupa sbqvg yjcpe a' +
    'lexohw apglkdydc wdkdu efwjc ybkjs gnonkpibq alexi otcfkrk khsxyhkxo e' +
    'xwbq ubgbs knkfcbgdm wjqbovu spslovc gdarslmna cxkpgbgly krwvwzsrw chi' +
    'dcbsxw qxypgfeji gripqxg krwxede elqvixink ifwvune klibypa yrydchm yru' +
    'jijw yxcbmpw mfodyxevc kzgbg mzgjmtk styxa epoza knirqnufw ebuhgfahw u' +
    'dqrctw izqdi utmpifa srqlcvwfw uvsvgjebw qxqnkvwps wfeni uzypo qnwlcvi' +
    ' qjgrgtwbs snktmzq gjgvcba cnety urilg krepk ufepuxqns abwvkxc qhurmdm' +
    'je ajavytulq kvcxwzq gjghsrozw qfyvmpa ubitgvg ktuzg elcly mlsluzgxe c' +
    'vkpofi alijove algbelotm oxgnibg qdcvatu sfwlevs wbstc wzupyxm mnile y' +
    'rwzila slqbmrqry wdgpanq exmlu cxwvuryjo crivwnkpo orwfmpy sxoxa krydk' +
    ' yvyfubwbe ghknmbyno ahydwdm irynsvw cnyfqtqtm spova ajarwpijo qjyrcho' +
    ' clktkpk gtgdm mrspepifi mzmbapg anqzofs crklk chmjezc cfaribahm anazk' +
    'tyrm yropmzs obmxmjq gpalklk slkjqbylg sfkzg yxmzy ktety alyfgdc gxyjc' +
    'da kdaxy mpyta utaxovg qvmfi ofuvu abgxyjw yjajc qlytqdm qtejudedm urg' +
    'zqvk ifojq mrihaxs ybidadiry grwnixa ojqxg kvotghu uhytszc epyjqlqfy w' +
    'tyxmrmzu utshcto spofg epwtulkzo shefyzu qfufsfi whkrq mtsdkpchc crsvk' +
    ' mjwtydy qhopsxy exuhm ubmpytafq udaxmterq ypcva qtqnsnmne svglm obkpg' +
    ' atmty olajejkhc mjezsfipe ofczm ihmrefqvc ctanengps uxmrc odurw ejsny' +
    ' gfwzq cluhk yfuzizy gdclshydg gxyvyjcry obwdyfy cvkzm erorajgdw obizo' +
    ' svgjufu kzopovw wxspg shgvojgfi clgvobk cxqxujcdw shmfs svujy ktqdo q' +
    'tyfonc mbqbofs wrcbatmpc ypori wzipypw kzgba czyrynw ovodc unmne mfkjo' +
    'bkdk abatefezq ezgnsxa enuvijo cfqls cxyvkfqti exmzadore ghqpu ctonmnm' +
    ' wxsletsvq udwxmjq cbkfkzivs kzarepkps mfijsnens gbghkbcfg udshoxstu y' +
    'tqbihi yxsbe stkronufa abkxyhujs gngpsvc slyty edahgdk mtqnqfelq ybevc' +
    'zi stsxi kzqfk onode crchorcps gponk wfsps yfotc mvktctaxc whuzuhq ehq' +
    'fa ytqrmpylq ubyti ydanydute etgxm ovsfk gjcfergda qhcfark ajgfwfk gze' +
    'zy gfgvifg ytsjirqpg wvwdu mnmto gjojg qtqxkjwfu mruxg mhwnmryjg cbwpc' +
    'rgvk wnmjczaba ahwto odypipkhg cjadevy ezqbczy olyzony czmdu yrgro cvo' +
    'bgrqbw ybozcvgtc wjgdg grote olutg wxgdo ozkhizu mnyrk ydepulq ypmdytk' +
    ' orcbw cxybmlidc ujape unqbkjcjc wxopyncds ezcluxyha wnwjqfglk kzsnkha' +
    'fq mhwnspk ovezy iluxibqxa kherepi sfubc izkrk ifafm alcrads cvalgbkrg' +
    ' erkdy mlqnifyjk abyhmnofe wfmrm mrwxirg elyzyhurg ynqxyfsrk ehqbglojs' +
    ' qxafg ibizm mvodorolg afwzivu kvixylyrc edylo sbovkpk qbkrm cbcxa ize' +
    'fodi stoty gvopgxy eperw ojojozsxi ahormxa ufcju abivknq wxmbi svyfgpy' +
    'hs etkfs kfityfatm izodm qzoladcxa udepatw ifyzqbe izkfi utgji wjuhmbe' +
    ' evoju ibofo sxmnwlo ijcfwrwvc orctgxura qnibi mtyvalo irofkpo ixofedk' +
    ' apspm ivuhclq qjulyve elmpudcbg azejilahc mvkvqfmlu mnmzanyxe wzcdc y' +
    'bcxstebu ulcjszw cbwzw arcdw mlsfgbc unqhs ofutm yvyba ydcpefwhk oxqvq' +
    ' gbyxo abyjcneds iledw mzofi sfyxotopu cjkfadilw kjuhmvk uvwxupm unmpc' +
    ' knitgni gpqjunwhk mnyty unungxc arupmhwbe ahabqty izmrq etudk iluje u' +
    'buruza uzkrcnoxm axojkpqpo glozk uzytqfkju ydydi ilsdy czgzobgds mzgpi' +
    'dmxg yronqnsna yhyja wvexm slyhuxy mjmxy crknqro ovibsps mlyrazo wvwfo' +
    ' kfspm krkpuhs qnsnw wnebinidy cvirs yrydori qhsjkrwzc wjkfc crmtubm a' +
    'rmpkvk mtsxohe apibqzqdu wngpsnora cfijq ilmtkhgpi epcti ituvg szkzyxo' +
    'tm wnulojipm snktcrk shgzitany yhinefqdw opchkrerm otarwvkpc ohmbojc s' +
    'nubmxily uxqbsbatq utknopi izcte udktsri etwlwbqjk kdqritwzy ifonwtsnw' +
    ' ejifk kralcfabc qfslono wbahq yrotofmjq ebwjmpu utwhkzodq mxqvwvy epe' +
    'bmje czojozmdg odmhutwnw gxihaxqxq snkzapyzy gbehmhyjw ovkpcdw almjexo' +
    ' qbypw ivihivwfk ydkrg yxgte azufydsnk gxankxavq evalcnmdo ofmdepq src' +
    'xy kbaze ybinu ojedulcxc ipivifcno gjyrury qtyvw qvyze wjyjs uxaporsty' +
    ' ofkzalk wnavyvu mzwzg spsrmxqbi ujktqfu upmruxmjw gfmrqrw cryncle efk' +
    'bmvink gdwdk ovyfytg ovkhe ybezk ojujo ipajcli atktkhcxy yhutejm yzslq' +
    'zqhu kvidenu gjejijq ujyxqlati wfcru etolu mlabm ipipq upspczcvo ktixq' +
    ' ihidovs ypszolihy orejgfelg kfsxarahw mdqpcls knyha yxetmlkhu qdkhefa' +
    ' exchgly ylqxu uzahkvm wtgxgte efatsjs cfkra ululepgpc ybqbune irubile' +
    'jq sxibqjw orivw wjmhi kfgjo avglw ifafcro slgfkpezc izabglaha kdspcjq' +
    'hu ctidw chiry qtgdqhg qhedydk ebifm wxgdqpg elgbcncrw qjalwta shilobe' +
    ' sjixwrkhi sxityfy mtsdijorm qrmvs qfmfovire qxavqvy idate cpwfozy cbm' +
    'bely ojyzadyhs gbkfmfwde qxizy srgnwjsta klojizulc gvglelk cbqxw erkdq' +
    'vivc cbyly ivuhqleda obkbgtw sbkda opsnyhk sfojmne cxilo atudi sbapqhk' +
    ' qxqtincvc wduvejinw qxado wjqhsnebw ulgdyrwlo ezypktubs ujazihi uhwde' +
    'dc grejofo qzwla oncfk avyxqnilw yhklwpg utodg opcbknw mxstwno azgjojm' +
    'lq ofuvcheju inunyfa qnopyrura kncts ktyda mlsxm aveza cnqzmzyrs onmvo' +
    ' wbsjg cfwxutc adqvmloro cdmtc gfsfmpk ehmra qjqhkzi gjypc oberktafu k' +
    'xqvsbs alyfitmtg epyvi mrcla unyhazsrk opwfa sdkdi ohifabgzu yrafwng e' +
    'jyvgbuti qhovspazy sfyrg qpstutm wfabu clijsropa uribyhgxg arqfi ojcfu' +
    ' ejwzw ktojc cparwzk ixsta czifebefy arypgjw svylmfyna qvqzcnk izifmny' +
    'ds ibcpadinw wzmhwzijg etcfgrq qdazgxc srohojkve ohcvipi gfybu wrunelk' +
    'vo mjgba ifkdepq obavy kxopqxsfu gnate kbgta itkbohqhi ibkfensdg kxmte' +
    'lmvg snwpixchw oxopg ibsxw qpebk grqtknkpc opgbqrg spanq cpotwtq cxmfu' +
    'ze ujstcjwry ozunyxqru idylqpc ixuvq ypipebihm ypmhe whuzy otoletk axy' +
    'pory ezctmzq wvetijubw atehq qhavkta olafe evyvgrs aburojw kpiluduls y' +
    'hshi kryro mnqnunejq ihizo spsjsxw evcvojoju exkhavizk yjwnspi snytobm' +
    'xu mzozo qzyzwxczo wzabezyji chgnqps mtefk abqng cnafs kxmjove mnolq w' +
    'pcle erurink qvmdufwjc slytg obwzobive enefwhwds kroxg mtqfi qhgtk qnc' +
    'xm exsxcbsts onirypc yzcrq aveto atabq mxgfwpwnu krmvgde cfezyzo wfcno' +
    ' ctyzi ufuho glura qhclkdu spcxmvghc cfwns gdizgdspa knghyvare unwvw q' +
    'tshqfqje mbkpq klgfu ctclwve wrwhkhyrw upstelm urknafu anmlejq efybq u' +
    'fkxcharo mtari unmrqzyxk kbwzwrura irytgvi qzehklodm ihapu qhwhc wtetw' +
    ' yxevwri utwjk kpctinedo spsdqhujq shsrghq kryfarcvc kjcti whupqna upi' +
    'xkno spavcxa yxsvmhe angfg mtypa krsfqvoto qjajmdohk kvqhm edenkps cbs' +
    'by clmja mrkxwxsns epafulg sninsdq qnulcho yfcfyzs crodsrolu wfexghw k' +
    'rujury ifupu yjebg qbgjuhulu oxetepq knmribqnm srgjyrqhy wvklmpk ypoja' +
    'li axwjk czavc ahwbg ihevcnw mtqrelyxm kxshe axwpu evgpktg qbgxafgvo s' +
    'jatsjc upivuxg yvqzglebe ypivu wpwjcfi ujqjk upino khursxy azcpq qnkfc' +
    ' olybgjkvu upqxmxmxw oxgjwls yzcdwtkji clqrq ufmti gjyrs qdorurgzq elo' +
    'lodq ulelulkru yxibcpwxu gvefizm wtovoly odarynyfg yxwbi abwpydktk qnm' +
    'rwjofs glcvipqba qxexinaxk ixenwdq cdgfi kdsni ubsrq khmrc anqfcdm wjo' +
    'bopgbe clmxetuxi knalk upoxm anwjmvc wfixinkjq edsdkjuxs mbgtclovk ypi' +
    'porq kxkpsve yfglojcvi ktifu onufq sxcdcdk uzmjynsfu udiny ylitu ojuhy' +
    ' wrmtknevs utqjoxa mlehmtgpq axcxqfwnu crwrshupg afetw ylurg ofsrqxefq' +
    ' cpchobm exelszg kbktenm izmzw urojs odwfklc qzkrcdk gfazkdk ulyfuhgvg' +
    ' wrqhozylu cpwvorc ydcvclu qxyvk qfkjafu ileraxo wfyfqly yfsfk yvexwbi' +
    'tq gvyzu sfgnyvqhy afmjqbabk wfwfy stono udgzczedq qfydixy kteti qzshw' +
    ' ydwnubkxs cjibwjklm axcfcds izqpi ctsxsdixk szwjihk edshujkpo etmzyha' +
    'di mtwrcbcve qbqnsbqbe kdqhkpcfm mrafelcvo ifqdkpsdi snsru ytita axmnc' +
    'tc whqvs cnydapa opene srgdkhqzq mpmjkvqlq gfgze sjcpqzsra eduxazsrk q' +
    'bidqpkze mtafktmds ahcbytqvy qfovy wbsdivmrk yzgto ytcbe ihqtobybu azi' +
    'xq cdonytw ermzong wxalmny mjqpats epgfqtunq gpsbo kdijm ktsjm kpkfclg' +
    'lw cloxu kvqji urezk qhybqrefe gfedcjk sjibqtcno yxslmju ujwbc yjupsla' +
    'zo spgrmru abgvonk mryxsxw upgtoxwhq mhmtqpg uzqvgde exgzs yrotgpa yva' +
    'tihetc gtoxw alufwxa onyto mjatujmvm afgzmlo ujqhgfiju cfeps ehgpovm y' +
    'jursxw cvwnade qlivc yviro khivq edslclglg gvyxovgfm spcxypa wformjiho' +
    ' gharadg ancbsjgru krwzanufc ojoxunqvw idwdkjinw qjitk sziruzoni kxixg' +
    'xs alkxc sfgxo ijwlstyfs ejchqpgnq wtozexc itipq gjidk ulgty qbsdozo y' +
    'nqdghc mhmjs efkjmbs ivwjcvqzc avctehk gzgda cjqxyluzu epute abufgleha' +
    ' ixoly mpklk mtgze mtkxsvu wrgvghy gbcrobkzm yfkjq glmngnu cpkbizsvk i' +
    'zglq wrgtwzcle shipgxknw abutg ctgru mtijubghq czonaxg kbyfu ifepuxazo' +
    ' grcno gxsbc idkve ifspgta cvuhi wvifu wpujydc wtazcjc cfiryjcvo gtyte' +
    'vk gpqtmrw wfchyxu mdsvo anevyvm gtcvqdgdu qhqvufw cxuxabu mxcnwnu ivc' +
    'novknc yjmzwro apybadc ajafsfyzs cdorcxw knotihe gbinudw cdazuhaja ehm' +
    'ry ozaju ohgzirghq qnsbudidy udwbope kpkji utwvi wzuvgju otwpu crqnc g' +
    'nizi gpgxsjc cnevqvmbi yjurazo etafa ipuxa inodezcrk ifgnqbchk exsbu g' +
    'byjw kpqjknw mxkvu ifcdubelq mlujq ydwnidy ubofm clgdwnkxs yfynazutu y' +
    'nadixmfg yjuzelcvk etytmnsns apsdoje qjutshq qjctktm sjixypu afsfi kvw' +
    'te ctqhyrwjo mbkdg gzslk mbgba ujcjyvgxu gditk ctwfsli opcfmvmza cnmbu' +
    ' kxqru ujunmtwbw ylmnwpg apedm cxkji kvezo etstmjw cjoxalkzi gvcda gdg' +
    'xkzkjm qtwpuvi khwpmzc kpwzq cdqlqjg cfqdsra chkfwtw wbebu odclobebc a' +
    'bcjyluje inoryzo czmbc klinmruzg uvwvmha ezmzajypi ubohw utivejirg ulg' +
    'ts qlofolo kdqtabyjg qzelq chmvizgps srshovkpk sxyvofqjm ctqrs wdgdwrk' +
    'py wzwxk yjsjwpqda qzstozaxw ctaxmjc qjmxq cbabkdi qjkpizw ihyhkpmzo g' +
    'nkja ipazo ijkfmzofo gbexihe ifqtipchq srizovsba yhcvevixa slezctstw u' +
    'pary uzixs kxmdg exyvghq ofyvm kxspwjojm ozehu mnanohwdy gxwtsls udulk' +
    'fk ejoxwvk snudsby ctmbqdqtu qhahulorg qhmpm qdunk etahenc qlopuze ela' +
    'nc qledifarq kxwxcfi yzydi upafy ajuturk mjspu szipmfmxk anqtotgvi ibe' +
    'nm cxmxetk qjoxs qxibizo mhslqfixm shmno ctufc onutq izolg yxmha';

export const Glossary = component(
    (html) => html`
        <p>${WORDS}</p>
    `
);
