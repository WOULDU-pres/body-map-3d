import type { Stretch, StretchId } from '../types'

export const STRETCHES: Record<StretchId, Stretch> = {
  side_bend: {
    id: 'side_bend',
    ko: '목 옆으로 기울이기',
    summary: '고개를 옆으로 기울여 목 옆과 어깨 위쪽을 늘립니다.',
    steps: [
      '허리를 펴고 앉아 정면을 봅니다.',
      '늘리려는 쪽 어깨를 편하게 내립니다.',
      '늘리려는 쪽의 반대편 어깨로 귀를 천천히 기울입니다.',
      '목 옆이 부드럽게 당기는 곳에서 20초 머뭅니다.',
      '천천히 가운데로 돌아와 잠깐 쉽니다. 3회 반복한 뒤 다른 쪽도 합니다.',
    ],
    caution: '통증, 저림, 어지러움이 있으면 바로 멈추고 전문가와 상의하세요.',
    holdSeconds: 20,
    reps: 3,
    sided: true,
    targets: ['trapezius', 'scalenes', 'sternocleidomastoid'],
    sources: [
      { title: 'MyHealth Alberta, Neck Spasm: Exercises (동작 방법, 유지 시간과 횟수)', url: 'https://myhealth.alberta.ca/Health/aftercareinformation/pages/conditions.aspx?hwid=zp4500' },
      { title: 'NHS inform, Exercises for neck muscle and joint problems (동작 방법)', url: 'https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/neck-and-back-problems-and-conditions/exercises-for-neck-problems' },
      { title: 'NISMAT, Upper Extremity and Neck Flexibility Program (동작 방법, 유지 시간과 횟수, 휴식)', url: 'https://nismat.org/patient-care/patient-education/injury-prevention/exercise-programs/upper-extremity-and-neck-flexibility-program' },
    ],
  },
  diagonal_nod: {
    id: 'diagonal_nod',
    ko: '대각선으로 고개 숙이기',
    summary: '고개를 돌린 채 비스듬히 숙여 목 뒤에서 어깨뼈로 이어지는 곳을 늘립니다.',
    steps: [
      '허리를 펴고 앉아 늘리려는 쪽 어깨를 편하게 내립니다.',
      '늘리려는 쪽의 반대편으로 고개를 45도쯤 돌립니다.',
      '고개를 돌린 쪽 겨드랑이를 보듯이 천천히 숙입니다.',
      '머리 무게로 부드럽게 늘리면서 30초 머뭅니다. 억지로 당기지 마세요.',
      '천천히 고개를 들고 정면으로 돌아와 잠깐 쉽니다. 3회 반복한 뒤 다른 쪽도 합니다.',
    ],
    caution: '통증, 어지러움이 있거나 팔이 저리면 바로 멈추고 전문가와 상의하세요.',
    holdSeconds: 30,
    reps: 3,
    sided: true,
    targets: ['levator_scapulae', 'trapezius', 'splenius_capitis', 'semispinalis_capitis'],
    sources: [
      { title: 'ColumbiaDoctors, Levator scapula stretch (동작 방법, 유지 시간과 횟수)', url: 'https://www.columbiadoctors.org/health-library/multimedia/levator-scapula-stretch' },
      { title: 'Robert Pettit, MD, Neck (Cervical Spine) Home Exercise Program (동작 방법, 45도, 유지 시간과 횟수)', url: 'https://robertpettitmd.com/exercise-programs/cervical.html' },
      { title: 'Human Kinetics, Levator scapulae stretch (Stretching Anatomy) (동작 방법, 늘어나는 근육)', url: 'https://us.humankinetics.com/blogs/excerpt/levator-scapulae-stretch' },
    ],
  },
  chin_tuck: {
    id: 'chin_tuck',
    ko: '턱 당기기',
    summary: '턱을 뒤로 당겨 목 앞 깊은 근육을 쓰고 목 뒤를 가볍게 늘립니다.',
    steps: [
      '앉거나 서서 허리를 펴고 정면을 봅니다.',
      '고개를 숙이지 말고 턱을 뒤로 천천히 당깁니다.',
      '목 뒤가 가볍게 늘어나는 곳에서 5초 머뭅니다.',
      '힘을 풀고 처음 자세로 돌아와 잠깐 쉽니다. 10회 반복합니다.',
    ],
    caution: '통증, 저림, 어지러움이 있거나 팔다리에 힘이 빠지면 바로 멈추고 전문가와 상의하세요.',
    holdSeconds: 5,
    reps: 10,
    sided: false,
    targets: ['semispinalis_capitis', 'splenius_capitis'],
    sources: [
      { title: 'Sherwood Forest Hospitals NHS, Neck pain (동작 방법, 유지 시간과 횟수)', url: 'https://sfh-tr.nhs.uk/services/msk-together-partnership/self-care/neck-pain' },
      { title: 'Cambridge University Hospitals NHS, Neck exercises and advice (동작 방법)', url: 'https://www.cuh.nhs.uk/patient-information/neck-exercises-and-advice' },
      { title: 'MyHealth Alberta, Neck: Exercises (동작 방법, 반복 사이 휴식)', url: 'https://myhealth.alberta.ca/Health/aftercareinformation/pages/conditions.aspx?hwid=ad1500' },
    ],
  },
}
