import Image from 'next/image'

export default function LandingScreen() {
  return (
    <div className="mili-landing">
      <Image src="/images/hero.jpg" alt="슬기로운 병영생활" width={543} height={1024} preload />
    </div>
  )
}
