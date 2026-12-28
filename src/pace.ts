export class Pace {
  private now = 0;
  private mean = 1 / 60;
  private mood = 0;
  private trial = 0;
  private before = 0;
  private due = 0;
  private up = 12;
  private down = 0;
  private wait = 20;

  step(dt: number, canSoften: boolean, canSharpen: boolean): number {
    if (dt > 0.1) return 0;
    this.now += dt;
    this.mean += (dt - this.mean) * Math.min(dt, 0.05);
    if (this.trial) {
      const awful = this.trial < 0 && this.mean > this.before * 1.3;
      if (this.now < this.due && !awful) return 0;
      const good = this.mean < this.before * (this.trial > 0 ? 0.93 : 1.05);
      if (!good && this.trial === 1 && canSoften) {
        this.trial = 2;
        this.due = this.now + 3;
        return 1;
      }
      const back = good ? 0 : -this.trial;
      if ((this.trial > 0) === good) this.up = this.now + (this.wait *= 2);
      else if (this.trial > 0) this.down = this.now + (this.wait *= 2);
      this.trial = this.mood = 0;
      return back;
    }
    this.mood = this.mean > 1 / 54 ? Math.max(0, this.mood) + dt : Math.min(0, this.mood) - dt;
    const stuck = !canSoften || this.now < this.down;
    if (this.mood > 1.4 && !stuck) this.trial = 1;
    else if ((this.mood < -10 || stuck) && canSharpen && this.now > this.up) this.trial = -1;
    else return 0;
    this.before = this.mean;
    this.due = this.now + 3;
    return this.trial;
  }
}
