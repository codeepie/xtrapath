import { Plus, X } from 'lucide-react'
import { MathView } from './MathView'

const categories = [
  { title: 'Functions & geometry', examples: [
    { name: 'Sine wave', texts: ['y = sin(x)'], help: 'Trig uses radians. Also: cos, tan, sec, csc, cot, inverse and hyperbolic trig.' },
    { name: 'Parabola', texts: ['y = x^2'], help: 'Powers, roots, logarithms, exp, absolute values, factorial, and binomial.' },
    { name: 'Circle', texts: ['x^2 + y^2 = 9'], help: 'Implicit equations and vertical lines are supported.' },
    { name: 'Absolute-value hyperbolas', texts: ['|y^2 - x^2| = 1'], help: 'Use paired |bars| or abs(expr).' },
    { name: 'Point', texts: ['(1, 2)'], help: 'Plot one point or use coordinate lists for a scatter plot.' },
  ] },
  { title: 'Inequalities & piecewise', examples: [
    { name: 'Shaded disk', texts: ['x^2 + y^2 <= 9'], help: 'Use <, <=, >, >= (or ≤/≥). Strict boundaries are dashed.' },
    { name: 'Restricted parabola', texts: ['y = x^2 {-2 <= x <= 2}'], help: 'Append {condition}. Multiple conditions are intersected.' },
    { name: 'Piecewise function', texts: ['y = {x < 0: -x, x >= 0: x^2}'], help: 'First matching condition wins; unmatched points are undefined. A final fallback is optional.' },
    { name: 'Restricted shaded region', texts: ['y > sin(x) {-pi <= x <= pi}'], help: 'Restrictions apply to both shading and boundaries.' },
  ] },
  { title: 'Custom functions, constants & lists', examples: [
    { name: 'Define and graph a function', texts: ['f(u) = u^3 - 2u', 'y = f(x)'], help: 'Functions may depend on other definitions, including forward references. Recursive definitions are rejected.' },
    { name: 'Named constant', texts: ['q = 3', 'y = q*cos(x)'], help: 'Use distinct names. a, b, c, k, m, n are reserved for the slider panel.' },
    { name: 'Family of lines', texts: ['L = [1, 2, 3]', 'y = L*x'], help: 'Lists support element-wise arithmetic, scalar broadcasting, and unary math functions.' },
    { name: 'Statistics', texts: ['mean([1, 2, 3, 4, 5])', 'stdev([1, 2, 3, 4, 5])'], help: 'Also median, variance, stdp, min, max, sum, product, quantile(list,q), dot(list,list), length.' },
  ] },
  { title: 'Parametric & polar curves', examples: [
    { name: 'Parametric ellipse', texts: ['(3cos(t), 2sin(t)) {0 <= t <= 2pi}'], help: 'Use (x(t), y(t)); t defaults to 0…2π. Set finite bounds with a restriction.' },
    { name: 'Lissajous curve', texts: ['(sin(3t), sin(2t)) {0 <= t <= 2pi}'], help: 'Add slider parameters to animate either coordinate.' },
    { name: 'Polar rose', texts: ['r = 3cos(4theta)'], help: 'Use theta or θ; default angular range is 0…2π.' },
    { name: 'Polar spiral', texts: ['r = theta/3 {0 <= theta <= 6pi}'], help: 'Polar radius can be negative; range bounds use radians.' },
  ] },
  { title: '3D surfaces', examples: [
    { name: '3D wave surface', texts: ['z = sin(x)*cos(y)'], help: 'Opens 3D automatically. Drag to orbit, scroll/pinch to zoom; use settings for bounds and wireframe.' },
    { name: '3D saddle', texts: ['z = (x^2-y^2)/4'], help: 'Graph z=f(x,y). Multiple surfaces share the same axes and use expression colors.' },
    { name: '3D Gaussian hill', texts: ['z = 3exp(-(x^2+y^2)/4)'], help: 'Real, finite samples create a mesh. Values outside the Z range are clipped, not clamped.' },
    { name: '3D restricted hemisphere', texts: ['z = sqrt(9-x^2-y^2) {x^2+y^2<=9}'], help: 'Restrictions create holes outside the domain. This is an explicit upper hemisphere, not implicit 3D plotting.' },
  ] },
  { title: 'Calculus, series & numerical analysis', examples: [
    { name: 'First derivative', texts: ['y = derivative(x^3, x)'], help: 'Numerical derivative. derivative(expr,var,point,order) supports orders 1 and 2.' },
    { name: 'Second derivative', texts: ['y = derivative(x^3, x, x, 2)'], help: 'Defined one-argument functions also accept f\'(x) and f\'\'(x).' },
    { name: 'Integral with a moving upper bound', texts: ['y = integral(sin(t), t, 0, x)'], help: 'Adaptive numerical definite integration. Undefined/divergent intervals are not plotted.' },
    { name: 'Finite Fourier series', texts: ['y = sum(sin(j*x)/j, j, 1, 12)'], help: 'sum(expr,var,start,end) and product(...) have integer bounds and at most 1,000 terms.' },
    { name: 'Bracketed root', texts: ['rootOf(t^2 - 2, t, 0, 2)'], help: 'Numerical bisection for a continuous residual with opposite endpoint signs. Not a symbolic equation solver.' },
    { name: 'Minimum location', texts: ['argmin((t-3)^2, t, -5, 5)'], help: 'Numerical argmin/argmax return the variable location on a unimodal interval; not global optimization.' },
  ] },
]

export function MathGuide({ count, onAdd, onClose }: { count: number; onAdd: (texts: string[]) => void; onClose: () => void }) {
  return <div className="modal-backdrop" onClick={onClose}><section className="examples-modal math-guide" role="dialog" aria-modal="true" aria-label="Math guide and examples" onClick={e => e.stopPropagation()}>
    <button className="modal-close icon-button" title="Close examples" onClick={onClose}><X size={20} /></button>
    <span className="eyebrow">EXPLORE THE MATHEMATICS</span><h2>More ways to graph.</h2>
    <p>Choose an example to add it to your workspace. Definitions and their graphs are added together.</p>
    {categories.map(category => <section className="example-category" key={category.title}><h3>{category.title}</h3>{category.examples.map(example => <button className="example-option" key={example.name} disabled={count + example.texts.length > 40} onClick={() => onAdd(example.texts)}><span><strong className="example-title">{example.name}</strong><span className="example-math-badge"><MathView text={example.texts[0]} /></span><small>{example.texts.join('; ')}<br />{example.help}</small></span><Plus size={17} /></button>)}</section>)}
    <p className="syntax-help">Data tables and linear, quadratic, cubic, exponential, logarithmic, and power regression are in the Manual panel. Table columns are lists named x_1, y_1, etc. Calculus, roots, curve tracing, and regression are numerical approximations, not a symbolic algebra system. Calculations have bounded complexity, samples, and list sizes to keep the browser responsive.</p>
  </section></div>
}
