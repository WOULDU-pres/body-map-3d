import type { Muscle, MuscleId } from '../types'

const DARTMOUTH_SHOULDER = {
  title: 'Dartmouth, Chapter 8: The Shoulder and Axilla',
  url: 'https://humananatomy.host.dartmouth.edu/BHA/public_html/part_2/chapter_8.html',
}

export const MUSCLES: Record<MuscleId, Muscle> = {
  trapezius: {
    id: 'trapezius',
    ko: '승모근',
    latin: 'Trapezius',
    role: '목 뒤에서 등 위쪽까지 넓게 덮은 근육입니다. 머리와 목, 등 위쪽을 움직이고 자세를 유지하는 일을 돕습니다.',
    habit: '책상 앞이나 운전석, 소파에서 몸을 앞으로 구부정하게 숙이고 오래 있으면 부담이 가기 쉽습니다.',
    stretches: ['side_bend', 'diagonal_nod'],
    sources: [
      { title: 'Cleveland Clinic, Trapezius Muscle', url: 'https://my.clevelandclinic.org/health/body/21563-trapezius-muscle' },
    ],
  },
  levator_scapulae: {
    id: 'levator_scapulae',
    ko: '견갑거근',
    latin: 'Levator scapulae',
    role: '목 옆쪽에서 어깨뼈 위쪽으로 이어지는 근육입니다. 어깨뼈를 위로 끌어 올립니다.',
    habit: '집중하거나 긴장할 때 어깨를 귀 쪽으로 으쓱 올리는 습관이 있으면 많이 쓰게 됩니다.',
    stretches: ['diagonal_nod'],
    sources: [
      { title: 'StatPearls, Levator Scapulae Muscles', url: 'https://www.ncbi.nlm.nih.gov/books/NBK553120/' },
      { title: 'UW Medicine, Want to Avoid Pain From Bad Posture? Take Breaks From Your Desk', url: 'https://rightasrain.uwmedicine.org/life/work/posture-neck-shoulder-pain-tips' },
    ],
  },
  sternocleidomastoid: {
    id: 'sternocleidomastoid',
    ko: '흉쇄유돌근',
    latin: 'Sternocleidomastoid',
    role: '귀 뒤에서 가슴 위쪽으로 비스듬히 내려오는 근육입니다. 목을 굽히고 고개를 돌리거나 기울일 때 씁니다.',
    habit: '바이올린 연주나 페인트칠, 목공처럼 목에 부담이 가는 자세를 오래 하면 뻐근해지기 쉽습니다.',
    stretches: ['side_bend'],
    sources: [
      { title: 'Cleveland Clinic, Sternocleidomastoid (SCM) Muscle', url: 'https://my.clevelandclinic.org/health/body/24939-sternocleidomastoid-scm-muscle' },
    ],
  },
  splenius_capitis: {
    id: 'splenius_capitis',
    ko: '두판상근',
    latin: 'Splenius capitis',
    role: '목 뒤쪽에 있는 근육입니다. 고개를 뒤로 젖히고, 같은 쪽으로 기울이거나 돌릴 때 씁니다.',
    habit: '고개를 깊이 숙인 채 스마트폰을 오래 보면 피로해지기 쉽습니다.',
    stretches: ['diagonal_nod', 'chin_tuck'],
    sources: [
      { title: 'University of Wisconsin, Muscles and Triangle of the Neck and Face', url: 'https://wisc.pb.unizin.org/virtualhumananatomylabmanual/chapter/__unknown__-9' },
      { title: '스마트폰 사용 자세와 목 주변 근육의 피로 연구 (PMC4905932)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4905932/' },
    ],
  },
  semispinalis_capitis: {
    id: 'semispinalis_capitis',
    ko: '두반극근',
    latin: 'Semispinalis capitis',
    role: '목 뒤 깊은 곳에서 머리를 받쳐 주는 근육입니다. 양쪽을 함께 쓰면 고개가 뒤로 젖혀집니다.',
    habit: '고개를 옆으로 많이 기울일수록 이 근육을 더 쓰게 됩니다. 한쪽으로 기울인 자세가 길어지지 않게 해 보세요.',
    stretches: ['diagonal_nod', 'chin_tuck'],
    sources: [
      { title: 'Dartmouth, Chapter 40: Muscles, vessels, nerves and joints of the back', url: 'https://humananatomy.host.dartmouth.edu/BHA/public_html/part_7/chapter_40.html' },
      { title: 'PLOS ONE, 머리 자세에 따른 목 근육 활동 연구', url: 'https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0150608' },
    ],
  },
  scalenes: {
    id: 'scalenes',
    ko: '사각근',
    latin: 'Scalenes',
    role: '목 옆쪽에서 위쪽 갈비뼈로 이어지는 근육입니다. 숨을 크게 들이쉴 때 갈비뼈를 들어 올립니다.',
    habit: '머리를 앞으로 쭉 내민 자세에서는 사각근의 앞쪽 부분을 더 많이 쓰게 됩니다.',
    stretches: ['side_bend'],
    sources: [
      { title: 'StatPearls, Scalenus Muscle', url: 'https://www.ncbi.nlm.nih.gov/books/NBK519058/' },
      { title: '머리를 내민 자세와 호흡 근육 활동 연구 (PMC5788792)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5788792/' },
    ],
  },
  rhomboids: {
    id: 'rhomboids',
    ko: '능형근',
    latin: 'Rhomboids',
    role: '등뼈와 어깨뼈 사이에 있는 근육입니다. 어깨뼈를 등 가운데로 모으고 위로 올립니다.',
    habit: '쉬지 않고 한 시간쯤 컴퓨터 작업을 하면 눌렀을 때 더 예민하게 느껴질 수 있습니다.',
    stretches: [],
    sources: [
      { title: 'StatPearls, Rhomboid Muscles', url: 'https://www.ncbi.nlm.nih.gov/books/NBK534856/' },
      { title: '연속 컴퓨터 작업과 목·어깨 근육의 압통 연구 (PMC3820223)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3820223/' },
    ],
  },
  supraspinatus: {
    id: 'supraspinatus',
    ko: '극상근',
    latin: 'Supraspinatus',
    role: '어깨뼈 위쪽에서 위팔뼈로 이어지는 근육입니다. 팔을 옆으로 들기 시작할 때 쓰고, 이어서 삼각근을 돕습니다.',
    habit: '팔을 옆으로 벌리거나 물건을 머리 위로 드는 동작을 되풀이하면 힘줄에 부담이 갈 수 있습니다.',
    stretches: [],
    sources: [
      DARTMOUTH_SHOULDER,
      { title: 'StatPearls, Supraspinatus Tendonitis', url: 'https://www.ncbi.nlm.nih.gov/books/NBK551702/' },
    ],
  },
  infraspinatus: {
    id: 'infraspinatus',
    ko: '극하근',
    latin: 'Infraspinatus',
    role: '어깨뼈 뒷면에서 위팔뼈로 이어지는 근육입니다. 팔을 바깥쪽으로 돌릴 때 씁니다.',
    habit: '야구공 던지기처럼 팔을 힘껏 던지는 동작을 자주 하면 힘줄에 부담이 갈 수 있습니다.',
    stretches: [],
    sources: [
      DARTMOUTH_SHOULDER,
      { title: 'HSS, Shoulder Impingement', url: 'https://www.hss.edu/health-library/conditions-and-treatments/list/shoulder-impingement' },
    ],
  },
  deltoid: {
    id: 'deltoid',
    ko: '삼각근',
    latin: 'Deltoid',
    role: '어깨를 둥글게 감싼 근육입니다. 팔을 앞, 옆, 뒤로 들어 올릴 때 씁니다.',
    habit: '수영이나 공 던지기처럼 팔을 머리 위로 올리는 동작을 되풀이하면 뻐근해지기 쉽습니다.',
    stretches: [],
    sources: [
      { title: 'Cleveland Clinic, Deltoid Muscles', url: 'https://my.clevelandclinic.org/health/body/21875-deltoid-muscles' },
    ],
  },
  pectoralis_major: {
    id: 'pectoralis_major',
    ko: '대흉근',
    latin: 'Pectoralis major',
    role: '가슴 앞쪽을 넓게 덮은 근육입니다. 팔을 앞으로 뻗거나 안쪽으로 돌리고 몸 쪽으로 모을 때 씁니다.',
    habit: '벤치프레스에서 바를 내릴 때처럼 무게를 버티며 팔을 벌리는 동작에서 힘줄에 큰 부담이 갑니다.',
    stretches: [],
    sources: [
      { title: 'HSS, Pectoralis Major Injuries', url: 'https://www.hss.edu/health-library/conditions-and-treatments/pectoralis-major-tendon-injuries' },
      { title: 'AAOS OrthoInfo, Pectoralis Tendon Tear', url: 'https://orthoinfo.aaos.org/en/diseases--conditions/pectoralis-tendon-tear/' },
    ],
  },
}
