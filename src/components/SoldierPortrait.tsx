'use client'

const appIcon = '/icon-192.png'

interface Props {
  avatar?: string | null
  size: number
  className: string
}

export default function SoldierPortrait({ avatar, size, className }: Props) {
  // 마이페이지에서 저장한 이미지에는 WebP 데이터 URL도 사용된다.
  // eslint-disable-next-line @next/next/no-img-element
  return <img
    className={className}
    src={avatar?.trim() || appIcon}
    alt=""
    width={size}
    height={size}
    onError={({ currentTarget }) => {
      if (currentTarget.getAttribute('src') !== appIcon) currentTarget.src = appIcon
    }}
  />
}
