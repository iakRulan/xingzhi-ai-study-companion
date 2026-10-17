// 演示兜底数据：真实杭州景点与飞猪商品链接（来自 flyai CLI 实际搜索结果）。
// 在线模式下，行程与酒店会优先使用 FlyAI 实时搜索结果。

export const REAL_POIS = {
  natureMuseum: {
    id: "184374029",
    name: "浙江自然博物院（杭州馆）",
    address: "浙江省杭州市下城区朝晖街道西湖文化广场6号",
    category: "博物馆",
    description:
      "前身是西湖博物馆，始建于1929年。通过“地球生命故事”“丰富奇异的生物世界”“绿色浙江”三大板块，展示生命的起源、古生物化石与生物多样性。",
    free: true,
    rank: "杭州展览展馆景点榜第9名",
    mainPic:
      "https://img.alicdn.com/imgextra/i3/6000000005113/O1CN01Wbp7x91ndnuL0qFSx_!!6000000005113-0-fliggyimage.jpg",
    jumpUrl:
      "https://router.feizhu.com/multi/webview?url=https%3A%2F%2Frouter.feizhu.com%2Fws%2F3HJW0K",
    latitude: "30.276814",
    longitude: "120.164581",
  },
  westLake: {
    id: "1886",
    name: "西湖风景名胜区",
    address: "浙江省杭州市西湖区龙井路1号",
    category: "山湖田园",
    description:
      "西湖古称“钱塘湖”，又名“西子湖”。湖面被孤山及苏堤、白堤分割为5个子湖区，是杭州最经典的自然与人文课堂。",
    free: true,
    rank: "杭州山湖田园景点榜第1名",
    mainPic:
      "https://img.alicdn.com/imgextra/i1/6000000007744/O1CN01wpyBDF274nqr0ykTm_!!6000000007744-0-fliggyimage.jpg",
    jumpUrl:
      "https://router.feizhu.com/multi/webview?url=https%3A%2F%2Frouter.feizhu.com%2Fws%2F0F3Tjx",
    latitude: "30.251955",
    longitude: "120.140461",
  },
  hangzhouMuseum: {
    id: "14761420",
    name: "杭州博物馆",
    address: "浙江省杭州市上城区清波街道粮道山18号",
    category: "博物馆",
    description:
      "馆藏以历年杭州出土的珍贵文物为主，包括国宝级文物战国水晶杯、越窑褐彩青瓷汕灯，以及良渚时期玉石器、吴越石刻星象图等。",
    free: true,
    rank: "杭州展览展馆景点榜第6名",
    mainPic:
      "https://img.alicdn.com/imgextra/i1/6000000003728/O1CN01m90NFw1dPT89zx7ET_!!6000000003728-0-fliggyimage.jpg",
    jumpUrl:
      "https://router.feizhu.com/multi/webview?url=https%3A%2F%2Frouter.feizhu.com%2Fws%2F2r7VKj",
    latitude: "30.239091",
    longitude: "120.166525",
  },
  silkMuseum: {
    id: "5679120",
    name: "中国丝绸博物馆",
    address: "浙江省杭州市西湖区西湖街道玉皇山路73-1号",
    category: "博物馆",
    description:
      "中国最大的丝绸专业博物馆，展示丝绸历史、工艺与服饰文化，适合亲子动手体验。",
    free: true,
    rank: "杭州展览展馆景点榜第3名",
    mainPic:
      "https://img.alicdn.com/imgextra/i1/6000000003790/O1CN01nwWpaf1drryagIAvl_!!6000000003790-0-fliggyimage.jpg",
    jumpUrl:
      "https://router.feizhu.com/multi/webview?url=https%3A%2F%2Frouter.feizhu.com%2Fws%2F3YpCY9",
    latitude: "30.2252",
    longitude: "120.1537",
  },
};

export const REAL_HOTEL = {
  id: "62900039",
  name: "和颐至尚-杭州西湖风景区银泰in77店（杭州旗舰店）",
  address: "延安路126号耀江广厦（近地铁1号线定安路站、中国美术学院南山路校区）",
  star: "高档型",
  price: "¥5xx",
  mainPic:
    "https://img.alicdn.com/imgextra/i4/O1CN01gFKRjWo6vGJ37MB6_!!4611686018427380615-0-fliggy_content_upload_image.jpg",
  detailUrl:
    "https://router.feizhu.com/multi/webview?url=https%3A%2F%2Frouter.feizhu.com%2Fws%2F3kHCNH",
};

export const SAMPLE_EXPLAIN = {
  subject: "霸王龙（Tyrannosaurus rex）骨架",
  confidence: 0.94,
  story:
    "很久很久以前，地球上住着一位“牙齿大王”——霸王龙。它的牙齿像香蕉一样粗，咬东西特别厉害；它的前爪却短短的，只有两根手指，像小手一样挂在胸前。今天你看到的这副骨头，就是它留给我们的“藏宝图”。",
  explore:
    "你面前的是霸王龙（T. rex）的骨架。它生活在约 6800 万年前的白垩纪晚期，体长约 12 米。注意看它的头骨：牙齿有香蕉那么粗，边缘还有小锯齿，适合咬碎骨头；前肢很短，只有两根手指。科学家通过化石推断，它可能跑得比你骑车还快一点，但关于它到底能跑多快，仍有争议。",
  expert:
    "霸王龙（Tyrannosaurus rex）属于兽脚类恐龙，生存于白垩纪末期的马斯特里赫特阶（约 6800–6600 万年前）。成年个体体长约 12–13 米，头骨长约 1.5 米；牙齿呈香蕉状、具锯齿边缘，咬合力估计可达数万牛顿。前肢显著退化，仅保留两指。关于其运动速度、是否具羽毛等，学界仍有讨论；现代系统发育研究普遍认为鸟类是兽脚类恐龙的直系后代。",
  facts: [
    { type: "史实", text: "霸王龙生活在约 6800 万–6600 万年前的白垩纪晚期。" },
    { type: "史实", text: "成年霸王龙体长约 12 米，头骨长约 1.5 米。" },
    { type: "史实", text: "霸王龙的前肢很短，只有两根手指。" },
    { type: "争议", text: "霸王龙的奔跑速度没有定论，估计约 20–30 公里/小时。" },
    { type: "传说", text: "电影里霸王龙跑得比汽车还快，这是艺术夸张。" },
  ],
  sources: [
    { name: "浙江自然博物院展签", note: "馆内化石与复原展示" },
    { name: "Smithsonian NMNH", note: "霸王龙骨架与科普资料" },
    { name: "古生物学通识资料", note: "白垩纪与兽脚类恐龙" },
  ],
  questions: [
    "霸王龙的牙齿为什么这么粗？",
    "恐龙是怎么变成鸟的？",
    "霸王龙的前爪为什么这么短？",
  ],
  task: {
    title: "数一数：霸王龙有几根手指？",
    prompt: "看看它的前肢，数一数有几根手指，再把它画下来。",
    badge: "小观察家",
  },
};

export const DEMO_PLAN = {
  title: "恐龙与西湖的一天",
  summary:
    "先去自然博物院找恐龙，数一数、画一画；下午到西湖边写生，最后去杭州博物馆找一只“水晶杯”。",
  dateLabel: "今日 · 杭州",
  weatherTip: "上午展馆人多，建议 9:30 前入馆；下午 15:00 可能有阵雨，西湖写生提前到 13:30 更合适。",
  stops: [
    {
      id: REAL_POIS.natureMuseum.id,
      name: REAL_POIS.natureMuseum.name,
      time: "09:30",
      duration: "2 小时",
      address: REAL_POIS.natureMuseum.address,
      why: "这里有恐龙骨架和古生物化石，正好接住孩子对恐龙的兴趣。",
      category: "博物馆",
      free: true,
      tasks: [
        {
          type: "找一找",
          title: "找到馆里最大的恐龙骨架",
          prompt: "它有多高？和你比一比，谁更高？",
          knowledge: "恐龙骨架由化石拼合而成，展示的是恐龙生前的样子。",
          badge: "恐龙侦探",
        },
        {
          type: "数一数",
          title: "霸王龙的前肢有几根手指？",
          prompt: "看看它的前爪，数一数，再画下来。",
          knowledge: "霸王龙的前肢只有两根手指，这是它的重要特征。",
          badge: "小观察家",
        },
        {
          type: "画一画",
          title: "画下你最喜欢的恐龙",
          prompt: "画出它的头、牙齿和尾巴，给它起个名字。",
          knowledge: "不同恐龙的牙齿和体型，和它们吃什么、怎么生活有关。",
          badge: "小画家",
        },
      ],
      booking: { label: "免费预约", url: REAL_POIS.natureMuseum.jumpUrl },
    },
    {
      id: REAL_POIS.westLake.id,
      name: REAL_POIS.westLake.name,
      time: "13:30",
      duration: "1.5 小时",
      address: REAL_POIS.westLake.address,
      why: "从室内走到户外，用眼睛和画笔观察真实的自然。",
      category: "山湖田园",
      free: true,
      tasks: [
        {
          type: "找一找",
          title: "找 3 种不同形状的叶子",
          prompt: "把它们排成一排，看看谁的边缘最特别。",
          knowledge: "叶子的形状和植物的生长环境、习性有关。",
          badge: "自然收藏家",
        },
        {
          type: "画一画",
          title: "画一画湖面的倒影",
          prompt: "先画一条水平线，再画树和云的倒影。",
          knowledge: "平静的水面像镜子，会反射岸边的景物。",
          badge: "小画家",
        },
        {
          type: "问一问",
          title: "西湖为什么叫“西”湖？",
          prompt: "猜一猜，再让行知告诉你答案。",
          knowledge: "西湖位于杭州城西，因而得名；历史上也用过“钱塘湖”等名字。",
          badge: "提问家",
        },
      ],
      booking: { label: "查看门票 / 游船", url: REAL_POIS.westLake.jumpUrl },
    },
    {
      id: REAL_POIS.hangzhouMuseum.id,
      name: REAL_POIS.hangzhouMuseum.name,
      time: "16:00",
      duration: "1 小时",
      address: REAL_POIS.hangzhouMuseum.address,
      why: "用一件“战国水晶杯”收尾，让孩子看到古人的手艺有多厉害。",
      category: "博物馆",
      free: true,
      tasks: [
        {
          type: "找一找",
          title: "找到战国水晶杯",
          prompt: "它看起来像不像今天的玻璃杯？",
          knowledge: "战国水晶杯用整块水晶雕成，是国宝级文物。",
          badge: "国宝猎人",
        },
        {
          type: "画一画",
          title: "画下它的轮廓",
          prompt: "注意杯口和杯底，哪一边更宽？",
          knowledge: "观察器物的轮廓，能帮助我们理解古人的用途和审美。",
          badge: "小画家",
        },
      ],
      booking: { label: "0 元预约", url: REAL_POIS.hangzhouMuseum.jumpUrl },
    },
  ],
  hotel: REAL_HOTEL,
};

export const DEMO_REPORT = {
  title: "今天，你是一位小小发现家",
  summary:
    "你完成了 3 个探索任务，提出了 2 个问题，还拿到了 3 枚徽章。你把恐龙、叶子和水晶杯连成了一条自己的知识线。",
  badges: ["恐龙侦探", "小观察家", "小画家"],
  knowledge: ["霸王龙", "白垩纪", "化石", "叶子形状", "战国水晶杯"],
  questions: ["霸王龙的牙齿为什么这么粗？", "恐龙是怎么变成鸟的？"],
  parentTips: [
    "孩子对恐龙的结构很感兴趣，回家可以一起拼一幅恐龙骨架图。",
    "把今天的画收进一本“旅行发现册”，下次出门继续画。",
    "关于“恐龙变成鸟”的问题，可以一起看一集自然博物馆的科普动画。",
  ],
  nextStop: "下次可以去中国丝绸博物馆，看看蚕宝宝和丝绸是怎么来的。",
};
