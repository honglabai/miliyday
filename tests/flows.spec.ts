import {test, expect, type Page} from '@playwright/test'

async function guest(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mili_guest','true')
    localStorage.setItem('mili_profile',JSON.stringify({name:'매우긴닉네임'.repeat(6),branch:'army',enlistDate:'2026-01-01'}))
  })
}

const profile = {id:'test-user', nickname:'봄', display_name:'봄', privacy_policy_agreed:true, role:'user',
  user_type:'soldier', branch:'army', enlist_date:'2026-01-01', rank_level:1}
async function member(page: Page) {
  const session = {access_token:'local-fixture',refresh_token:'fixture-refresh',user:profile,expires_at:2100000000}
  await page.context().addCookies([{name:'sb-example-auth-token', value:'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'),url:'http://127.0.0.1:4186'}])
  await page.route('https://*.supabase.co/**', route => route.fulfill({
    json:route.request().url().includes('/profiles?') ? profile : []
  }))
  page.on('dialog', async dialog => { await dialog.accept() })
}

test('320·390·768px와 큰 글자에서 메뉴와 프로필이 겹치지 않는다', async ({page}) => {
  await guest(page)
  await page.route('https://*.supabase.co/**',r => r.fulfill({json:[]}))
  await page.goto('/')
  const profileButton = page.getByRole('button',{name:'내 프로필 열기'})
  await expect(profileButton).toBeVisible()
  const logo = page.locator('header h1 img')
  await expect(logo).toHaveAttribute('src', '/icon-192.png')
  await expect(logo).toHaveJSProperty('naturalWidth', 192)
  await expect(page.locator('.mili-hero img')).toHaveAttribute('src', '/icon-192.png')
  for (const width of [320,390,768,844]) {
    await page.setViewportSize({width,height:width===844 ? 390 : 844})
    for (const size of ['100%','200%']) {
      await page.evaluate(s => { document.documentElement.style.fontSize = s }, size)
      const links = page.locator('nav a')
      await expect(links).toHaveCount(7)
      await expect(page.locator('header')).toHaveCSS('height', '55px')
      await expect(logo).toHaveCSS('height', '44px')
      const brand = await page.locator('header h1').boundingBox()
      expect(brand!.x + brand!.width).toBeLessThanOrEqual((await profileButton.boundingBox())!.x)
      expect((await profileButton.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      const bounds = await links.evaluateAll(items => items.map(item => item.getBoundingClientRect().width))
      expect(Math.min(...bounds)).toBeGreaterThanOrEqual(44)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy()
    }
  }
})

test('홈과 복무현황은 닉네임과 시계 왼쪽에 정사각형 사진을 표시한다', async ({page}) => {
  await member(page)
  const avatar = '/images/hero.jpg'
  await page.route('**/rest/v1/profiles?*', r => r.fulfill({json:{...profile, nickname:'육대장', avatar_url:avatar}}))
  for (const path of ['/', '/service']) {
    await page.goto(path)
    const hero = page.locator('.mili-hero')
    const photo = hero.locator('img')
    await expect(photo).toHaveAttribute('src', avatar)
    await photo.evaluate((img: HTMLImageElement) => img.decode())
    await expect(page.locator('header h1 img')).toHaveAttribute('src', '/icon-192.png')
    await expect(page.locator('header button img')).toHaveAttribute('src', avatar)
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({width,height:844})
      await expect(page.locator('header')).toHaveCSS('height', '55px')
      const pic = (await photo.boundingBox())!
      const title = (await hero.getByRole('heading', {name:/육대장/}).boundingBox())!
      const clock = (await hero.getByRole('timer').boundingBox())!
      const elapsed = (await hero.getByText('복무기간 중 경과').boundingBox())!
      const timerSize = width === 320 ? '22.4px' : width === 390 ? '27.3px' : '32px'
      await expect(hero.getByRole('timer')).toHaveCSS('font-size', timerSize)
      await expect(hero.getByText(/^전역일 .*08:00/)).toHaveCSS('font-size', '15.04px')
      await expect(hero.locator('.mili-row b').first()).toHaveCSS('font-size', '16px')
      expect(pic.width).toBeCloseTo(pic.height, 0)
      expect(pic.x + pic.width).toBeLessThan(Math.min(title.x, clock.x))
      expect(title.y).toBeLessThan(pic.y + pic.height)
      expect(elapsed.y).toBeGreaterThanOrEqual(pic.y + pic.height)
      expect(elapsed.x).toBeCloseTo(pic.x, 0)
    }
  }
})

test('연동 시 복무 카드에는 용사 사진, 상단 프로필에는 내 사진을 표시한다', async ({page}) => {
  await member(page)
  const viewer = {...profile, user_type:'family', connected_soldier_id:'linked', avatar_url:'/icon.png'}
  const soldier = {...profile, id:'linked', nickname:'연동용사', avatar_url:'/images/hero.jpg'}
  await page.route('**/rest/v1/profiles?*', r => {
    const params = new URL(r.request().url()).searchParams
    const row = params.get('id') === 'eq.linked' ? soldier : viewer
    const avatar = params.get('select')?.includes('avatar_url') ? row.avatar_url : null
    return r.fulfill({json:{...row, avatar_url:avatar}})
  })
  await page.goto('/')
  await expect(page.locator('.mili-hero h2')).toContainText(soldier.nickname)
  await expect(page.locator('.mili-hero img')).toHaveAttribute('src', soldier.avatar_url)
  await expect(page.locator('header button img')).toHaveAttribute('src', viewer.avatar_url)
})

test('사진을 열지 못하면 병사 아이콘으로 대체하고 시계 갱신 중에 재요청하지 않는다', async ({page}) => {
  await member(page)
  await page.route('**/rest/v1/profiles?*', r => r.fulfill({json:{...profile,avatar_url:'/missing-photo.jpg'}}))
  let attempts = 0
  await page.route('**/missing-photo.jpg', r => {
    attempts++
    return r.fulfill({status:404,body:''})
  })
  await page.clock.setFixedTime(new Date('2026-01-02T10:00:00+09:00'))
  await page.goto('/')
  const photo = page.locator('.mili-hero img')
  await expect(photo).toHaveAttribute('src', '/icon-192.png')
  await expect(photo).toHaveJSProperty('naturalWidth', 192)
  await expect(page.locator('header button img')).toHaveAttribute('src', '/icon-192.png')
  expect(attempts).toBeGreaterThan(0)
  const initial = attempts
  const clock = page.getByRole('timer')
  const value = await clock.innerText()
  await page.clock.setFixedTime(new Date('2026-01-02T10:00:01+09:00'))
  await expect(clock).not.toHaveText(value)
  expect(attempts).toBe(initial)
})

test('동일 작성 시각 51건을 20건씩 읽고 실패한 페이지를 재시도한다', async ({page}) => {
  await guest(page)
  let retry = true
  const calls:number[] = []
  await page.route('https://*.supabase.co/**', async route => {
    const params = new URL(route.request().url()).searchParams
    const offset = Number(params.get('offset'))
    calls.push(offset)
    if (offset === 20 && retry) { retry=false; return route.fulfill({status:400,json:{message:'fixture'}}) }
    const json = Array.from({length:51},(_,i) => ({id:String(100-i),title:'검사 글 '+i,body:'본문',created_at:'2026-01-01T00:00:00Z'}))
    await route.fulfill({json:json.slice(offset,offset+Number(params.get('limit')))})
  })
  await page.goto('/board')
  await expect(page.locator('article')).toHaveCount(20)
  await page.getByText('더 보기').click()
  await page.getByText(/조회 실패/).click()
  await expect(page.locator('article')).toHaveCount(40)
  await page.getByText('더 보기').click()
  await expect(page.locator('article')).toHaveCount(51)
  expect(calls).toEqual([0,20,20,40])
})

test('글 저장 실패 후 입력을 유지하고 보상 실패 시 재등록하지 않는다', async ({page}) => {
  await member(page)
  let posts = 0
  await page.route('**/rest/v1/posts?*', async route => {
    if (route.request().method() !== 'POST') return route.fulfill({json:[]})
    posts++
    if (posts===1) return route.fulfill({status:400,json:{message:'fixture'}})
    await route.fulfill({json:{id:'post',...route.request().postDataJSON(),created_at:new Date().toISOString()}})
  })
  await page.route('**/rpc/earn_content_reward', r => r.fulfill({status:400,json:{}}))
  await page.goto('/board')
  await page.getByText(/글쓰기/).click()
  await page.getByPlaceholder('제목을 입력하세요').fill('가상 제목')
  await page.getByPlaceholder(/내용을 자세히/).fill('작성 중')
  await page.getByText('등록하기').click()
  await expect(page.getByPlaceholder(/내용을 자세히/)).toHaveValue('작성 중')
  await page.getByText('등록하기').click()
  await expect(page.getByText(/글 저장 완료/)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(posts).toBe(2)
})

test('지인과 비공개 글에는 공유 버튼을 만들지 않는다', async ({page}) => {
  await member(page)
  await page.route('**/rpc/visible_feed**',route => route.fulfill({json:
    ['public','private','connections'].map((visibility,i) => ({id:String(i),visibility,caption:visibility,user_id:profile.id,created_at:new Date().toISOString()}))}))
  await page.goto('/share')
  await expect(page.getByText('private',{exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:/📤 공유/})).toHaveCount(1)
})

test('포인트 조회 실패 뒤 정상 0P를 구별한다', async ({page}) => {
  await member(page)
  let fail = true
  await page.route('**/rest/v1/profiles?select=points&*', async r => {
    if (fail) return r.fulfill({status:400,json:{}})
    return r.fulfill({json:{points:0}})
  })
  await page.goto('/points')
  await expect(page.getByText(/포인트 조회 실패/)).toBeVisible()
  fail = false
  await page.getByText(/포인트 조회 실패/).click()
  await expect(page.getByText('현재 보유 포인트')).toBeVisible()
  await expect(page.getByText(/^0\s*P$/)).toBeVisible()
})

test('휴가 역순은 차단하고 실패 시 초안을 남긴다', async ({page}) => {
  await member(page)
  let inserts = 0
  await page.route('**/rest/v1/vacation_records**', async route => {
    if (route.request().method() !== 'POST') return route.fulfill({json:[]})
    inserts++
    return route.fulfill({status:400,json:{message:'fixture'}})
  })
  await page.goto('/vacation')
  const open = page.getByRole('button',{name:/휴가 등록하기/})
  await expect(open).toHaveCSS('min-height','44px')
  await open.click()
  await page.getByPlaceholder(/첫 정기휴가/).fill('휴가 초안')
  const dates = page.locator('input[type=date]')
  await dates.nth(0).fill('2027-01-02')
  await dates.nth(1).fill('2027-01-01')
  const submit = page.getByRole('button',{name:'등록하기',exact:true})
  await expect(submit).toBeDisabled()
  expect(inserts).toBe(0)
  await dates.nth(1).fill('2027-01-02')
  await submit.click()
  await expect(submit).toBeEnabled()
  expect(inserts).toBe(1)
  await expect(page.getByPlaceholder(/첫 정기휴가/)).toHaveValue('휴가 초안')
})

test('인증 메일 확인 전에는 프로필 작성 단계로 이동하지 않는다', async ({page}) => {
  await page.route('https://*.supabase.co/**',r => r.fulfill({json:{id:'pending',identities:[{}]}}))
  await page.goto('/onboarding')
  await page.getByRole('button',{name:'회원가입',exact:true}).first().click()
  await page.getByPlaceholder('이메일 주소').fill('example@example.invalid')
  await page.getByPlaceholder(/6자 이상/).fill('test-password')
  await page.getByPlaceholder('비밀번호 확인').fill('test-password')
  await page.getByText('이메일로 가입하기').click()
  await expect(page.getByText(/인증 메일을 보냈습니다/)).toBeVisible()
  await expect(page.getByText('선택 완료')).toHaveCount(0)
})

test('30초 동안 공지 DOM과 요청을 유지하고 시계만 갱신한다', async ({page}) => {
  await guest(page)
  await page.clock.install({time:new Date('2026-03-01T10:00:00+09:00')})
  let loads = 0
  await page.route('https://*.supabase.co/**',r => {
    loads++
    return r.fulfill({json:[{id:'notice',title:'공지 원문',body:'가상 공지',created_at:'2026-01-01'}]})
  })
  await page.goto('/')
  const notice = page.locator('[aria-label="공지사항"]')
  await expect(notice).toContainText('공지 원문')
  await page.evaluate(() => {
    for (const label of ['[aria-label="공지사항"]','[role=timer]']) {
      const el = document.querySelector(label)!
      let n = 0
      new MutationObserver(() => { el.setAttribute('data-count',String(++n)) })
        .observe(el,{subtree:true,childList:true,characterData:true})
    }
  })
  await page.clock.runFor(30000)
  expect(loads).toBe(1)
  await expect(notice).not.toHaveAttribute('data-count',/.+/)
  const ticks = Number(await page.getByRole('timer').getAttribute('data-count'))
  console.log('30 seconds:',ticks,'clock updates,',loads,'notice request')
  expect(ticks).toBeGreaterThan(270)
})

test('회원 탈퇴 취소와 서버 거절 시 기존 세션을 유지한다', async ({ page }) => {
  await member(page)
  let called = 0
  await page.route('**/functions/v1/delete-account', route => {
    called++
    return route.fulfill({ status:503, json:{error:'not_ready'} })
  })
  await page.goto('/mypage')
  const open = page.getByText('탈퇴하려면 여기를 눌러주세요.')
  await open.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(called).toBe(0)
  await open.click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('button').first().click()
  await modal.getByRole('button').last().click()
  await modal.getByRole('button',{name:'탈퇴하기'}).click()
  await expect(modal.getByRole('button',{name:'탈퇴하기'})).toBeEnabled()
  expect(called).toBe(1)
  await expect(page).toHaveURL(/mypage/)
})

test('탈퇴 전 삭제 범위를 안내하고 본인 확인 후 기기 기록을 지운다', async ({page}) => {
  await member(page)
  await page.route('**/functions/v1/delete-account', route => route.fulfill({json:{ok:true}}))
  await page.goto('/mypage')
  await page.getByText('탈퇴하려면 여기를 눌러주세요.').click()
  await page.evaluate(() => localStorage.setItem('mili_rank_test-user', '2'))
  const modal = page.getByRole('dialog')
  await modal.getByRole('button').first().click()
  await modal.getByRole('button').last().click()
  await expect(modal).toContainText('글·댓글·사진')
  await expect(modal).toContainText('내 글에 달린 댓글')
  const request = page.waitForRequest(r => r.url().endsWith('/functions/v1/delete-account') && r.method() === 'POST')
  await modal.getByRole('button',{name:'탈퇴하기'}).click()
  const sent = await request
  expect(sent.postDataJSON()).toEqual({confirm:'delete-my-account'})
  expect(sent.headers().authorization).toBe('Bearer local-fixture')
  await expect(page).toHaveURL(/onboarding/)
  expect(await page.evaluate(() => localStorage.getItem('mili_rank_test-user'))).toBeNull()
})

async function expectCardGap(page: Page, selector: string, expected: number) {
  const cards = page.locator(selector)
  await expect(cards.nth(1)).toBeVisible()
  const gaps = await cards.evaluateAll(els => els.slice(1).map((el, i) =>
    el.getBoundingClientRect().top - els[i].getBoundingClientRect().bottom))
  expect(gaps.every(gap => Math.abs(gap - expected) < 0.1)).toBeTruthy()
}

test('메뉴 제목과 탭의 서체·크기·굵기를 통일하고 전역일은 기존 크기를 유지한다', async ({page}) => {
  await member(page)
  await page.route('**/rest/v1/profiles?select=points&*', r => r.fulfill({json:{points:500}}))
  await page.setViewportSize({width:390, height:844})
  for (const path of ['/', '/service', '/salary', '/vacation', '/board', '/benefits', '/share', '/mypage', '/points']) {
    await page.goto(path)
    const main = page.getByRole('main')
    const title = main.locator(path === '/mypage' ? '.mili-title' : 'h2').first()
    await expect(title).toHaveCSS('font-size', '18px')
    await expect(title).toHaveCSS('font-weight', '800')
    const family = await page.locator('body').evaluate(el => getComputedStyle(el).fontFamily)
    await expect(title).toHaveCSS('font-family', family)
    if (['/board', '/benefits', '/vacation', '/mypage', '/points'].includes(path)) {
      const tabs = main.locator('button[aria-pressed]')
      for (const tab of [tabs.first(), tabs.last()]) {
        await expect(tab).toHaveCSS('font-family', family)
        await expect(tab).toHaveCSS('font-size', '15px')
        await expect(tab).toHaveCSS('font-weight', '700')
      }
    }
    if (path === '/salary') await expect(main.getByText(/^\d{4}\.\d{2}\.\d{2}$/)).toHaveCSS('font-size', '18px')
    if (path === '/vacation') await expect(main.getByText(/08:00$/)).toHaveCSS('font-size', '15px')
  }
})

test('홈과 복무현황은 공통 줄 높이를 사용하고 박스 간격과 터치 영역을 유지한다', async ({page}) => {
  await guest(page)
  await page.route('https://*.supabase.co/**', route => route.fulfill({json:[]}))
  for (const path of ['/', '/service']) {
    await page.goto(path)
    await expect(page.getByRole('timer')).toBeVisible()
    const first = page.locator('.mili-panel').first()
    await expect(first).toHaveCSS('padding','6.6px 8px')
    await expect(first).toHaveCSS('line-height','22.3608px')
    await expect(first.locator('.mili-row').first()).toHaveCSS('height','28px')
    await expect(page.locator('.mili-panel a.mili-row')).toHaveCSS('min-height','44px')
    await expect(first).toHaveCSS('border-radius','18px')
    await expectCardGap(page, '.mili-stack > .mili-panel', 6)
  }
})

test('월급, 마이페이지, 밀포인트의 요약 박스도 같은 여백을 사용한다', async ({page}) => {
  await member(page)
  await page.route('**/rest/v1/profiles?select=points&*', r => r.fulfill({json:{points:500}}))
  await page.route('**/rest/v1/point_transactions**', r => r.fulfill({json:Array.from({length:12}, (_,i) => ({
    id:String(i), type:'post_reward', description:'글 작성 ' + i, amount:50, created_at:'2026-12-01T00:00:00Z'
  }))}))
  await page.setViewportSize({width:390,height:844})
  for (const path of ['/salary', '/mypage', '/points']) {
    await page.goto(path)
    const summary = page.locator('main > .mili-cards > div').first()
    await expect(summary).toHaveCSS('padding', '6.6px 8px')
    await expect(summary).toHaveCSS('line-height', '22.3608px')
    if (path === '/salary') await expect(page.locator('.salary-month').first()).toHaveCSS('padding', '4.4px 2px')
  }
  await expect(page.locator('.mili-note')).toHaveCSS('padding', '3.3px 5px')
  const rows = page.locator('main > .mili-cards > div:last-child > div')
  await expect(rows).toHaveCount(12)
  await expect(rows.first()).toHaveCSS('padding', '4.4px 8px')
  const navTop = (await page.getByRole('navigation').boundingBox())!.y
  const visible = await rows.evaluateAll((items, bottom) =>
    items.filter(item => item.getBoundingClientRect().bottom <= bottom).length, navTop)
  expect(visible).toBe(9)
  await rows.last().evaluate(row => row.scrollIntoView({block:'center'}))
  const last = await rows.last().boundingBox()
  expect(last!.y + last!.height).toBeLessThanOrEqual(navTop)
  await expect(rows.last()).toContainText('글 작성 11')
})

test('휴가 화면의 큰 박스 사이에는 6px, 안쪽 일정 사이에는 4px을 둔다', async ({page}) => {
  await member(page)
  await page.route('**/rest/v1/vacation_records**', route => route.fulfill({json:
    ['01','04','07'].map(day => ({id:day,title:'휴가 '+day,type:'regular',days:1,
      start_date:'2099-01-'+day,end_date:'2099-01-'+day}))}))
  await page.goto('/vacation')
  await expect(page.getByText('휴가 07')).toBeVisible()
  await expect(page.locator('main > .mili-cards > div').first()).toHaveCSS('padding', '6.6px 8px')
  await expect(page.getByRole('button', {name:'휴가 07 삭제'})).toHaveCSS('min-height', '44px')
  await expect(page.locator('main > .mili-cards > div:last-child .mili-subcards > div').first()).toHaveCSS('padding', '2.2px 5px')
  await expectCardGap(page, 'main > .mili-cards > *', 6)
  await expectCardGap(page, 'main > .mili-cards > div:last-child .mili-subcards > div', 4)
})

test('커뮤니티와 혜택은 게시글을 6px 간격의 박스로 표시하고 버튼 크기를 유지한다', async ({ page }) => {
  await guest(page)
  const rows = Array.from({length: 6}, (_, i) => ({
    id: String(i), user_id: 'writer', title: '휴가 준비 ' + i,
    body: i === 5 ? '첫 번째 줄\n둘째 줄\n마지막 줄' : '출발 전에 일정을 확인해 주세요.',
    profiles: profile, created_at: '2026-12-01T00:00:00Z', category: '꿀팁', likes_count: 2, comments_count: 1
  }))
  await page.route('https://*.supabase.co/**', r => r.fulfill({json: rows}))
  await page.setViewportSize({width:390, height:844})
  for (const path of ['/board', '/benefits']) {
    await page.goto(path)
    const posts = page.locator('article')
    await expect(posts).toHaveCount(rows.length)
    await expect(posts.nth(1)).toHaveCSS('border-radius', '16px')
    await expect(posts.nth(1)).not.toHaveCSS('box-shadow', 'none')
    await expectCardGap(page, 'article', 6)
    const body = posts.first().locator('.post-body p')
    await expect(posts.first().locator('.post-byline')).toHaveCSS('padding', '4.4px 8px 2.2px')
    await expect(posts.first().locator('.post-body')).toHaveCSS('padding', '2.2px 8px 5.5px')
    await expect(posts.first().getByRole('heading')).toHaveCSS('font-size', '16px')
    await expect(posts.first().locator('.post-time')).toHaveCSS('font-size', '13px')
    await expect(body).toHaveCSS('font-size', '15px')
    await expect(body).toHaveCSS('line-height', '22.3608px')
    const multiline = posts.last().locator('.post-body p')
    expect((await multiline.boundingBox())!.height).toBeCloseTo(22.3608 * 3, 0)
    const fourth = await posts.nth(3).boundingBox()
    expect(fourth!.y + fourth!.height).toBeLessThanOrEqual((await page.getByRole('navigation').boundingBox())!.y)
    const actions = await posts.first().getByRole('button').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().height))
    expect(actions.length).toBeGreaterThanOrEqual(4)
    expect(Math.min(...actions)).toBeGreaterThanOrEqual(44)
    await page.setViewportSize({width:320, height:844})
    await page.getByRole('button', {name:'전체', exact:true}).click()
    expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy()
    await page.setViewportSize({width:390, height:844})
  }
})

test('생활공유 글쓰기는 목록 위에 있고 사진과 본문이 그대로 표시된다', async ({page}) => {
  await member(page)
  await page.route('**/rpc/visible_feed**', route => route.fulfill({json:[{
    id:'1', user_id:profile.id, visibility:'public', profiles: profile, caption:'생활공유 본문',
    images:['/icon.png', '/icon-192.png'], created_at:'2026-12-01T00:00:00Z'
  }]}))
  await page.goto('/share')
  const article = page.locator('article')
  await expect(article).toContainText('생활공유 본문')
  await expect(article.locator('p.post-body')).toHaveCSS('font-size','15px')
  await expect(article.locator('p.post-body')).toHaveCSS('padding','2.2px 8px 5.5px')
  await expect(article.locator('p.post-body')).toHaveCSS('line-height','22.3608px')
  await expect(article).toHaveCSS('border-radius', '16px')
  await expect(article.getByAltText('post')).toHaveCount(2)
  const write = page.getByRole('button',{name:/글쓰기/})
  const bounds = await write.boundingBox()
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual((await article.boundingBox())!.y)
  await write.click()
  await expect(page.getByRole('dialog',{name:'글쓰기'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
