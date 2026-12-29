import java.nio.charset.StandardCharsets;

class Welcome {
    public static void main(String[] args) throws Exception {
        var process = new ProcessBuilder("target/debug/dc-web",
            "examples/templates/Welcome.dc", "Welcome")
            .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        try (var stdin = process.getOutputStream()) {
            stdin.write("""
                {"name":"Ada","show":true}
                """.getBytes(StandardCharsets.UTF_8));
        }
        var output = process.getInputStream().readAllBytes();
        if (process.waitFor() != 0) throw new IllegalStateException("Render failed");
        System.out.println(new String(output, StandardCharsets.UTF_8));
    }
}
